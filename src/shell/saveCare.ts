import type { DogId } from '../dogs/types';
import { applyEvents, earn } from '../save/apply';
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
  opening?: {
    readonly pets: Map<DogId, number>;
    readonly held: HeldCare[];
  };
}

function eligible(visit: Visit, step: number, events: readonly Care[]): Care['what'][] {
  const actions: Care['what'][] = [];
  if (step < visit.startsAt) return actions;
  for (const event of events) {
    if (event.what === 'pet') {
      if (step < (visit.nextStroke.get(event.dog) ?? 0)) continue;
      visit.nextStroke.set(event.dog, step + STROKE_STEPS);
    }
    actions.push(event.what);
  }
  return actions;
}

/** The caller supplies this visit's strokes only if the first read already
 * finished and the returned record includes those strokes. */
function seed(visit: Visit, save: Save, counted?: Map<DogId, number>): void {
  if (save.schema !== 2 || !save.earned) return;
  for (const [dog, progress] of Object.entries(save.dogs)) {
    if (progress.pets > (counted?.get(dog) ?? 0)) visit.nextStroke.set(dog, STROKE_STEPS);
  }
}

function credits(visit: Visit, held: readonly HeldCare[]) {
  const actions = held.flatMap(({ step, events }) => eligible(visit, step, events));
  if (!actions.length) return;
  const now = held.at(-1)!.now;
  return (save: Save) => earn(save, actions, now);
}

/** Count care at once. Choose any waiting credits against the record before
 * this visit's care joins it, in the very same transaction. */
function begin(store: SaveStore): Visit {
  const visit: Visit = { steps: 0, startsAt: 0, nextStroke: new Map() };
  let prepared: number | undefined;
  function settle() {
    const opening = visit.opening;
    visit.opening = undefined;
    if (store.status.peek() === 'unavailable' && store.unavailableReason.peek() !== 'sandbox') {
      // An interrupted opening write committed nothing. Reconsider the whole
      // interval under the same conservative rule as an unavailable device.
      prepared = undefined;
      visit.nextStroke.clear();
      visit.startsAt = STROKE_STEPS;
    } else if (prepared === undefined) {
      seed(visit, store.current(), opening?.pets);
    }
    if (!opening) return;
    // Only care after the transaction took its snapshot still needs credit.
    const change = credits(visit, opening.held.slice(prepared ?? 0));
    if (change) {
      store.update(change);
      void store.flush();
    }
  }
  if (store.status.peek() === 'opening') {
    const held: HeldCare[] = [];
    visit.opening = { pets: new Map(), held };
    store.prepareOnOpen((known) => {
      seed(visit, known);
      prepared = held.length;
      return credits(visit, held);
    });
    const stop = store.status.subscribe((status) => {
      if (status === 'opening') return;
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
      if (!visit) visits.set(store, (visit = begin(store)));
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
    // A replay applies the same chosen actions without advancing the clock.
    const actions = visit && !visit.opening && playerCareKinds ? eligible(visit, visit.steps, playerCareKinds) : [];
    store.update((save) => {
      const next = applyEvents(save, care, now);
      return actions.length ? earn(next, actions, now) : next;
    });
  };
}
