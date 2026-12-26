import type { DogId } from '../dogs/types';
import { applyEvents, earn } from '../save/apply';
import type { DeviceRead, DeviceWrite } from '../save/db';
import { dogEntry } from '../save/schema';
import type { SaveStore } from '../save/store';
import type { Save } from '../save/types';
import { SIM_HZ } from '../sim';
import type { SimEvent, World } from '../sim/types';

type Care = Extract<SimEvent, { kind: 'care' }>;
const STROKE_STEPS = 20 * SIM_HZ;

interface HeldCare {
  readonly step: number;
  readonly events: readonly Care[];
  readonly now: number;
}

interface Visit {
  steps: number;
  startsAt: number;
  readonly nextStroke: Map<DogId, number>;
  /** The visit's view including its own care before any other tab joins it. */
  observed?: Save;
  strokePending?: boolean;
  opening?: {
    readonly pets: Map<DogId, number>;
    readonly held: HeldCare[];
  };
}

/** An unavailable device can count credits after a full interval of play.
 * A balance and new purchases still need the complete record. */
function canEarn(store: SaveStore): boolean {
  return store.walletBalance() !== null || (store.status.peek() === 'unavailable' &&
    store.unavailableReason.peek() === 'unavailable' && !store.syncHold());
}

/** Returning to a connected guest with pending edits goes straight to a write.
 * That view stays provisional through any retries until its balance is ready. */
function awaitingRead(store: SaveStore): boolean {
  const status = store.status.peek();
  return status === 'opening' || store.syncHold() === 'capacity' ||
    ((status === 'saving' || status === 'unsaved') && store.walletBalance() === null);
}

function eligible(visit: Visit, step: number, events: readonly Care[]): Care[] {
  const actions: Care[] = [];
  if (step < visit.startsAt) return actions;
  for (const event of events) {
    if (event.what === 'pet') {
      if (step < (visit.nextStroke.get(event.dog) ?? 0)) continue;
      visit.nextStroke.set(event.dog, step + STROKE_STEPS);
    }
    actions.push(event);
  }
  return actions;
}

/** Either an earning stroke or a repeat alongside another credit can
 * raise both counters. In that tie allow a full interval for this dog. */
function newerStroke(before: Save, after: Save, dog: DogId, counted = 0): boolean {
  return after.schema === 2 && after.earned > (before.schema === 2 ? before.earned : 0) &&
    (dogEntry(after.dogs, dog)?.pets ?? 0) > (dogEntry(before.dogs, dog)?.pets ?? 0) + counted;
}

function observeStrokes(visit: Visit, before: Save, after: Save, counted?: ReadonlyMap<DogId, number>): void {
  for (const dog of Object.keys(after.dogs)) {
    if (newerStroke(before, after, dog, counted?.get(dog))) visit.nextStroke.set(dog, visit.steps + STROKE_STEPS);
  }
}

/** A different action can bring in another tab's stroke. Start the interval
 * when we see it, counting only this visit's active steps from here. */
function observe(visit: Visit, store: SaveStore): void {
  if (visit.opening || store.syncHold()) return;
  const current = store.current();
  const prior = visit.observed;
  if (prior === current) return;
  if (!prior) {
    // An unavailable device can have earlier progress. Its first readable
    // copy is the starting point for comparisons between visits.
    if (store.status.peek() === 'saved') visit.observed = current;
    return;
  }
  observeStrokes(visit, prior, current);
  visit.observed = current;
}

/** Check both the step's own view and the record before this batch. Two
 * changes replayed together cannot count one another as a second visit. */
function creditKinds(actions: readonly Care[], record: Save, write?: DeviceWrite, before?: Save,
  counted?: ReadonlyMap<DogId, number>): Care['what'][] {
  return actions.filter(({ what, dog }) => {
    if (what !== 'pet') return true;
    if (write?.base && newerStroke(write.base, write.stored, dog)) return false;
    const earlier = write?.earlier;
    if (earlier?.base && newerStroke(earlier.base, earlier.stored, dog)) return false;
    return !before || !newerStroke(before, record, dog, counted?.get(dog));
  }).map(({ what }) => what);
}

/** The caller supplies this visit's strokes only if the first read already
 * finished and the returned record includes those strokes. */
function seed(visit: Visit, save: Save, counted?: Map<DogId, number>): void {
  if (save.schema !== 2 || !save.earned) return;
  for (const [dog, progress] of Object.entries(save.dogs)) {
    if (progress.pets > (counted?.get(dog) ?? 0)) {
      // A first read can arrive after this visit has already earned a stroke.
      visit.nextStroke.set(dog, Math.max(STROKE_STEPS, visit.nextStroke.get(dog) ?? 0));
    }
  }
}

function waitingActions(visit: Visit, held: readonly HeldCare[]): Care[] {
  return held.flatMap(({ step, events }) => eligible(visit, step, events));
}

/** A single provisional stroke is covered even if the other tab earned it.
 * A second could raise the view above the shared total. Let the transaction
 * choose those credits while every care count stays immediate. */
function record(store: SaveStore, visit: Visit | undefined, care: readonly Care[], actions: readonly Care[], now: number,
  retry?: { prior?: Save; counted: ReadonlyMap<DogId, number> }): void {
  const stroke = actions.findIndex(({ what }) => what === 'pet');
  const before = stroke < 0 ? undefined : retry ? retry.prior : visit?.observed;
  const provisional = visit && before && store.unavailableReason.peek() === null;
  const first = provisional && !visit.strokePending ? stroke : -1;
  const visible = provisional ? actions.filter(({ what }, index) => what !== 'pet' || index === first) : actions;
  // An immediate credit can equal the other tab's new total. Check the
  // original read on confirmation, even if the displayed tally stays equal.
  const confirmed = provisional ? (read: DeviceRead) => {
    if (first >= 0) visit.strokePending = false;
    if (read.base) observeStrokes(visit, read.base, read.stored);
  } : undefined;
  const careOnly = (save: Save) => applyEvents(save, care, now);
  store.update((save, write) => {
    const next = careOnly(save);
    const selected = write ? actions : visible;
    return selected.length ? earn(next, creditKinds(selected, save, write, before, retry?.counted), now) : next;
  }, confirmed, careOnly);
  if (visit?.observed && !visit.opening) visit.observed = store.current();
  if (visit && first >= 0 && store.hasUnsavedChanges.peek()) visit.strokePending = true;
}

/** Count care at once. Choose any waiting credits against the record before
 * this visit's care joins it, in the very same transaction. */
function begin(store: SaveStore, visit: Visit = { steps: 0, startsAt: 0, nextStroke: new Map() }): Visit {
  let prepared: { count: number; prior: Save; clock: Visit } | undefined;
  function settle() {
    const opening = visit.opening;
    visit.opening = undefined;
    const interrupted = store.status.peek() === 'unavailable' && store.unavailableReason.peek() !== 'sandbox';
    if (interrupted) {
      // Only the proposed batch used the temporary clock. Keep any interval
      // that started in this visit before the hold.
      visit.startsAt = Math.max(visit.startsAt, STROKE_STEPS);
    } else if (prepared) {
      for (const [dog, next] of prepared.clock.nextStroke) {
        visit.nextStroke.set(dog, Math.max(next, visit.nextStroke.get(dog) ?? 0));
      }
    } else if (opening && visit.observed) {
      // A known guest can reopen with its batch already fixed. Compare with the
      // last view before the retry, excluding this visit's own later strokes.
      observeStrokes(visit, visit.observed, store.current(), opening.pets);
    } else {
      seed(visit, store.current(), opening?.pets);
    }
    if (!interrupted) visit.observed = store.current();
    if (!opening || !canEarn(store)) return;
    // On retry the memory view has only this visit's care. Compare with the
    // actual read, allowing for our strokes replayed ahead of these credits.
    const held = interrupted ? opening.held : opening.held.slice(prepared?.count ?? 0);
    const actions = waitingActions(visit, held);
    if (actions.length) {
      const retry = interrupted ? { prior: prepared?.prior, counted: opening.pets } : undefined;
      record(store, visit, [], actions, held.at(-1)!.now, retry);
      void store.flush();
    }
  }
  if (awaitingRead(store)) {
    const held: HeldCare[] = [];
    visit.opening = { pets: new Map(), held };
    store.prepareOnOpen(() => {
      const batch = held.slice();
      const before = visit.observed;
      const clock: Visit = { steps: visit.steps, startsAt: visit.startsAt, nextStroke: new Map(visit.nextStroke) };
      return (known) => {
        // A copy that does not fit must not start a stroke interval. Only a completed
        // transaction can carry these steps into the rest of the visit.
        if (before) observeStrokes(clock, before, known);
        else seed(clock, known);
        prepared = { count: batch.length, prior: known, clock };
        const actions = waitingActions(clock, batch).map(({ what }) => what);
        if (!actions.length) return;
        const now = batch.at(-1)!.now;
        return (save) => earn(save, actions, now);
      };
    });
    const stop = store.status.subscribe(() => {
      if (awaitingRead(store)) return;
      stop();
      settle();
    });
  } else settle();
  return visit;
}

/** One clock per active save. Rebuilding the room keeps it. A sandbox starts its own. */
export function createCareWriter() {
  const visits = new WeakMap<SaveStore, Visit>();
  return (store: SaveStore, { events, playerCareKinds }: Pick<World, 'events' | 'playerCareKinds'>): void => {
    let visit: Visit | undefined;
    if (playerCareKinds) {
      visit = visits.get(store);
      if (!visit || (!visit.opening && awaitingRead(store))) {
        visit = begin(store, visit);
        visits.set(store, visit);
      }
      observe(visit, store);
      visit.steps++;
    }
    if (!events.length) return;
    const care = events.filter((event) => event.kind === 'care');
    if (!care.length) return;
    const now = Date.now();
    // Care is counted immediately. Only credit can wait for an earlier record.
    if (visit?.opening) {
      const { pets, held } = visit.opening;
      for (const e of care) if (e.what === 'pet') pets.set(e.dog, (pets.get(e.dog) ?? 0) + 1);
      if (playerCareKinds?.length) held.push({ step: visit.steps, events: playerCareKinds, now });
    }
    // An eligible stroke starts its interval even if another visit has
    // already earned it by the time this write reaches the device.
    const actions = visit && !visit.opening && playerCareKinds?.length && canEarn(store)
      ? eligible(visit, visit.steps, playerCareKinds) : [];
    record(store, visit, care, actions, now);
  };
}
