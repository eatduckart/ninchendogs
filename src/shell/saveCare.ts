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

interface HeldCopy {
  readonly step: number;
  readonly provisional: readonly DogId[];
  readonly compare: (read: DeviceRead) => DeviceRead;
}

type Waiting = HeldCare | HeldCopy;

interface Opening {
  readonly held: Waiting[];
  read?: DeviceRead;
  prepared?: { count: number; prior: Save; clock: Visit };
}

interface Visit {
  steps: number;
  readonly nextStroke: Map<DogId, number>;
  /** The last complete device record, before any pending care in this visit. */
  observed?: Save;
  /** A first read supplies a comparison even if it has not committed. */
  comparison?: Save;
  /** Strokes queued before any read share the first record they will see. */
  pendingRead?: { known?: Save };
  strokePending?: boolean;
  opening?: Opening;
  files?: HeldCopy[];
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
      if (visit.files?.some((file) =>
        step < file.step + STROKE_STEPS && file.provisional.includes(event.dog))) continue;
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

function creditedSince(before: Save, after: Save): DogId[] {
  return Object.keys(after.dogs).filter((dog) => newerStroke(before, after, dog));
}

function restart(visit: Visit, dogs: readonly DogId[], step = visit.steps): void {
  for (const dog of dogs) {
    visit.nextStroke.set(dog, Math.max(step + STROKE_STEPS, visit.nextStroke.get(dog) ?? 0));
  }
}

function receiveFile(visit: Visit, file: HeldCopy, read?: DeviceRead): void {
  if (!read) {
    (visit.files ??= []).push(file);
    return;
  }
  const { base, stored } = file.compare(read);
  if (base) restart(visit, creditedSince(base, stored), file.step);
}

function seed(visit: Visit, save: Save, start = 0): void {
  if (save.schema !== 2 || !save.earned) return;
  for (const [dog, progress] of Object.entries(save.dogs)) {
    if (progress.pets > 0) {
      // A first read can arrive after this visit has already earned a stroke.
      restart(visit, [dog], start);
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
  store.onCreditRead((event) => {
    if (event.kind === 'opening') {
      // Before the first completed read we can still see a genuine change
      // between two attempts. The first-visit interval is seeded separately.
      if (visit.comparison) restart(visit, creditedSince(visit.comparison, event.known));
      // Bind those strokes once. Another attempt may already include a
      // stroke from a second tab, even if the first write was interrupted.
      if (visit.pendingRead) {
        visit.pendingRead.known = event.known;
        visit.pendingRead = undefined;
      }
      visit.comparison = event.known;
      return;
    }
    if (event.kind === 'copy') {
      // A file starts intervals for later strokes only. Keep its place among
      // the waiting actions instead of changing an earlier stroke's clock.
      const provisional = creditedSince(event.before, event.after);
      if (!event.compare) restart(visit, provisional);
      else {
        const file = { step: visit.steps, provisional, compare: event.compare };
        if (visit.opening) visit.opening.held.push(file);
        else receiveFile(visit, file);
      }
      return;
    }
    const { base, stored } = event.read;
    const prior = base ?? visit.observed;
    if (event.movedGuest) {
      // Adopting a new guest skips preparation. A clock from a previous
      // capacity hold belongs to the earlier guest.
      if (visit.opening) visit.opening.prepared = undefined;
      visit.nextStroke.clear();
      visit.strokePending = false;
      seed(visit, stored, visit.steps);
    } else if (prior) restart(visit, creditedSince(prior, stored));
    else seed(visit, stored);
    if (!event.movedGuest) {
      for (const file of visit.files ?? []) receiveFile(visit, file, event.read);
    }
    visit.files = undefined;
    if (visit.opening) visit.opening.read = event.read;
    visit.comparison = undefined;
    visit.observed = event.saved;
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

function waitingActions(visit: Visit, held: readonly Waiting[], from: number, read?: DeviceRead) {
  const actions: Care[] = [];
  let now = 0;
  for (const item of held) {
    if ('compare' in item) receiveFile(visit, item, read);
    else if (item.step >= from) {
      actions.push(...eligible(visit, item.step, item.events));
      now = item.now;
    }
  }
  return { actions, now };
}

/** A single provisional stroke is covered even if the other tab earned it.
 * A second could raise the view above the shared total. Let the transaction
 * choose those credits while every care count stays immediate. */
function record(store: SaveStore, visit: Visit | undefined, care: readonly Care[], actions: readonly Care[], now: number,
  prior = visit?.observed ?? visit?.comparison): void {
  const stroke = actions.findIndex(({ what }) => what === 'pet');
  const pending = visit && stroke >= 0 && !prior ? (visit.pendingRead ??= {}) : undefined;
  const provisional = visit && stroke >= 0 && store.unavailableReason.peek() === null;
  const first = provisional && !visit.strokePending ? stroke : -1;
  const visible = provisional ? actions.filter(({ what }, index) => what !== 'pet' || index === first) : actions;
  const confirmed = provisional ? () => {
    if (first >= 0) visit.strokePending = false;
  } : undefined;
  const careOnly = (save: Save) => applyEvents(save, care, now);
  store.update((save, write, replay) => {
    const next = careOnly(save);
    const selected = write ? actions : visible;
    return selected.length ? earn(next, creditKinds(selected, write ?? replay, prior ?? pending?.known), now) : next;
  }, confirmed, careOnly);
  if (visit && first >= 0 && store.hasUnsavedChanges.peek()) visit.strokePending = true;
}

/** Count care at once. Choose waiting credits against the record before
 * this visit's care joins it, in the very same transaction. */
function begin(store: SaveStore, visit: Visit): void {
  const held: Waiting[] = [];
  const opening: Opening = { held };
  visit.opening = opening;
  store.prepareOnOpen(() => {
    const count = held.length;
    const batch = [...(visit.files ?? []), ...held];
    const before = visit.observed;
    const clock: Visit = { steps: visit.steps, nextStroke: new Map(visit.nextStroke) };
    return (known) => {
      // Use a temporary clock until the whole transaction has finished.
      if (before) restart(clock, creditedSince(before, known));
      else seed(clock, known);
      opening.prepared = { count, prior: known, clock };
      const { actions, now } = waitingActions(clock, batch, 0, { base: before ?? null, stored: known });
      if (!actions.length) return;
      const kinds = actions.map(({ what }) => what);
      return (save) => earn(save, kinds, now);
    };
  });
  const stop = store.status.subscribe(() => {
    if (awaitingRead(store)) return;
    stop();
    visit.opening = undefined;
    const { prepared } = opening;
    const interrupted = store.status.peek() === 'unavailable';
    if (prepared && !interrupted) {
      for (const [dog, next] of prepared.clock.nextStroke) {
        visit.nextStroke.set(dog, Math.max(next, visit.nextStroke.get(dog) ?? 0));
      }
    }
    // Only the completed batch has its credits. Later care, or an interrupted
    // attempt, still needs a decision against the record before replay.
    const remaining = interrupted ? held : held.slice(prepared?.count ?? 0);
    const { actions, now } = waitingActions(visit, remaining, firstStep(store), opening.read);
    if (actions.length) {
      record(store, visit, [], actions, now, interrupted ? prepared?.prior : undefined);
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
      visit.opening.held.push({ step: visit.steps, events: playerCareKinds, now });
    }
    // An eligible stroke starts its interval even if another visit has
    // already earned it by the time this write reaches the device.
    const actions = visit && !visit.opening && playerCareKinds?.length && visit.steps >= firstStep(store)
      ? eligible(visit, visit.steps, playerCareKinds) : [];
    record(store, visit, care, actions, now);
  };
}
