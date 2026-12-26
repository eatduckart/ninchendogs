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
  readonly nextStroke: Map<DogId, number>;
  /** The last complete device record, before any pending care in this visit. */
  observed?: Save;
  strokePending?: boolean;
  opening?: HeldCare[];
}

/** A visit with its own complete record keeps earning through an interruption.
 * Otherwise an unavailable device needs a full active interval. */
function firstStep(store: SaveStore): number {
  if (store.walletBalance() !== null) return 0;
  if (store.unavailableReason.peek() === 'unavailable' && !store.syncHold()) return STROKE_STEPS;
  return Infinity;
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
function newerStroke(before: Save, after: Save, dog: DogId): boolean {
  return after.schema === 2 && after.earned > (before.schema === 2 ? before.earned : 0) &&
    (dogEntry(after.dogs, dog)?.pets ?? 0) > (dogEntry(before.dogs, dog)?.pets ?? 0);
}

function observeStrokes(visit: Visit, before: Save, after: Save): void {
  for (const dog of Object.keys(after.dogs)) {
    if (newerStroke(before, after, dog)) visit.nextStroke.set(dog, visit.steps + STROKE_STEPS);
  }
}

function seed(visit: Visit, save: Save): void {
  if (save.schema !== 2 || !save.earned) return;
  for (const [dog, progress] of Object.entries(save.dogs)) {
    if (progress.pets > 0) {
      // A first read can arrive after this visit has already earned a stroke.
      visit.nextStroke.set(dog, Math.max(STROKE_STEPS, visit.nextStroke.get(dog) ?? 0));
    }
  }
}

/** Compare the two sides of the actual read. A replayed view could include
 * both another tab's stroke and this visit's own previously deferred credit. */
function startVisit(store: SaveStore): Visit {
  const visit: Visit = { steps: 0, nextStroke: new Map() };
  if (store.walletBalance() !== null) {
    visit.observed = store.current();
    seed(visit, visit.observed);
  }
  store.onCreditRead(({ base, stored }, saved) => {
    const prior = base ?? visit.observed;
    if (prior) observeStrokes(visit, prior, stored);
    else seed(visit, stored);
    if (saved) visit.observed = saved;
  });
  return visit;
}

/** A read can be interrupted after both copies arrive. Its record still
 * tells us what a different tab added before the next attempt. */
function sharedStroke(read: DeviceRead, dog: DogId, prior?: Save): boolean {
  const before = read.base ?? prior;
  return !!before && newerStroke(before, read.stored, dog);
}

function creditKinds(actions: readonly Care[], write?: DeviceWrite, prior?: Save): Care['what'][] {
  return actions.filter(({ what, dog }) => {
    if (what !== 'pet' || !write) return true;
    return !sharedStroke(write, dog, prior) && !(write.earlier && sharedStroke(write.earlier, dog, prior));
  }).map(({ what }) => what);
}

function waitingActions(visit: Visit, held: readonly HeldCare[], from = 0): Care[] {
  return held.flatMap(({ step, events }) => step < from ? [] : eligible(visit, step, events));
}

/** A single provisional stroke is covered even if the other tab earned it.
 * A second could raise the view above the shared total. Let the transaction
 * choose those credits while every care count stays immediate. */
function record(store: SaveStore, visit: Visit | undefined, care: readonly Care[], actions: readonly Care[], now: number,
  prior?: Save): void {
  const stroke = actions.findIndex(({ what }) => what === 'pet');
  const provisional = visit && stroke >= 0 && store.unavailableReason.peek() === null;
  const first = provisional && !visit.strokePending ? stroke : -1;
  const visible = provisional ? actions.filter(({ what }, index) => what !== 'pet' || index === first) : actions;
  const confirmed = provisional ? () => {
    if (first >= 0) visit.strokePending = false;
  } : undefined;
  const careOnly = (save: Save) => applyEvents(save, care, now);
  store.update((save, write) => {
    const next = careOnly(save);
    const selected = write ? actions : visible;
    return selected.length ? earn(next, creditKinds(selected, write, prior), now) : next;
  }, confirmed, careOnly);
  if (visit && first >= 0 && store.hasUnsavedChanges.peek()) visit.strokePending = true;
}

/** Count care at once. Choose waiting credits against the record before
 * this visit's care joins it, in the very same transaction. */
function begin(store: SaveStore, visit: Visit): void {
  const held: HeldCare[] = [];
  visit.opening = held;
  let prepared: { count: number; prior: Save; clock: Visit } | undefined;
  store.prepareOnOpen(() => {
    const batch = held.slice();
    const before = visit.observed;
    const clock: Visit = { steps: visit.steps, nextStroke: new Map(visit.nextStroke) };
    return (known) => {
      // Use a temporary clock until the whole transaction has finished.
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
    visit.opening = undefined;
    const interrupted = store.status.peek() === 'unavailable';
    if (prepared && !interrupted) {
      for (const [dog, next] of prepared.clock.nextStroke) {
        visit.nextStroke.set(dog, Math.max(next, visit.nextStroke.get(dog) ?? 0));
      }
    }
    // Only the completed batch has its credits. Later care, or an interrupted
    // attempt, still needs a decision against the record before replay.
    const remaining = interrupted ? held : held.slice(prepared?.count ?? 0);
    const actions = waitingActions(visit, remaining, firstStep(store));
    if (actions.length) {
      record(store, visit, [], actions, remaining.at(-1)!.now, interrupted ? prepared?.prior : undefined);
      void store.flush();
    }
  });
}

/** One clock per active save. Rebuilding the room keeps it. A sandbox starts its own. */
export function createCareWriter() {
  const visits = new WeakMap<SaveStore, Visit>();
  return (store: SaveStore, { events, playerCareKinds }: Pick<World, 'events' | 'playerCareKinds'>): void => {
    let visit: Visit | undefined;
    if (playerCareKinds) {
      visit = visits.get(store);
      if (!visit) {
        visit = startVisit(store);
        visits.set(store, visit);
      }
      if (!visit.opening && awaitingRead(store)) begin(store, visit);
      visit.steps++;
    }
    if (!events.length) return;
    const care = events.filter((event) => event.kind === 'care');
    if (!care.length) return;
    const now = Date.now();
    // Care is counted immediately. Only credit can wait for an earlier record.
    if (visit?.opening && playerCareKinds?.length) {
      visit.opening.push({ step: visit.steps, events: playerCareKinds, now });
    }
    // An eligible stroke starts its interval even if another visit has
    // already earned it by the time this write reaches the device.
    const actions = visit && !visit.opening && playerCareKinds?.length && visit.steps >= firstStep(store)
      ? eligible(visit, visit.steps, playerCareKinds) : [];
    record(store, visit, care, actions, now);
  };
}
