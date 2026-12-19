/**
 * The motion-audit readout (dev mode only). While the dev tools are open, the page offers
 *
 *   window.ninchendogsDev.snapshot()
 *
 * which returns, as plain JSON-safe data, what every dog at home and every toy was last drawn
 * doing: the sim's state, the brain's routine and mood hold, and the view's clips, gaze, lids and
 * grip. It reads only; nothing it does changes play. A recorder can call it on each captured frame
 * and line the two up. It lives in the dev chunk, so ordinary play never loads it, and it goes
 * away with the dev tools.
 */
import type { DogId } from '../dogs/types';
import type { DogProbe } from '../engine/types';
import type { ToyId } from '../game/ids';
import type { MindReadout } from '../sim/readout';
import type { DogState, ToyFlight, ToyState, Vec2, Vec3 } from '../sim/types';
import type { DevHooks } from './types';

export const SNAPSHOT_VERSION = 1;

export interface DogSnapshot {
  readonly id: DogId;
  readonly pos: Vec2;
  readonly heading: number;
  readonly speed: number;
  /** The sim's action and posture (what it asks the view to show). */
  readonly action: DogState['action'];
  readonly actionStartedAt: number;
  readonly posturePhase: DogState['posturePhase'];
  readonly posture: DogState['posture'];
  readonly mood: DogState['mood'];
  readonly lookAt: DogState['lookAt'];
  readonly holding: ToyId | null;
  readonly petting: DogState['petting'];
  /** The routine, mood hold, glance and posture machine; null when the sim has no mind for it. */
  readonly mind: MindReadout | null;
  /** What the view last drew for this dog; null before the home is on screen. */
  readonly drawn: Omit<DogProbe, 'dog'> | null;
}

export interface ToySnapshot {
  readonly id: ToyId;
  readonly state: 'resting' | 'held' | 'flight';
  readonly pos: Vec2;
  readonly heldBy: DogId | null;
  readonly flight: ToyFlight | null;
  /** A toss waiting for the flight under way to end. */
  readonly then: ToyFlight | null;
  readonly sight: ToyState['sight'] | null;
  /** Where the view last drew it, or null. */
  readonly drawn: Vec3 | null;
}

export interface DevSnapshot {
  readonly version: typeof SNAPSHOT_VERSION;
  /** performance.now() when read. */
  readonly at: number;
  /** The latest sim step: seconds and tick. */
  readonly simTime: number;
  readonly tick: number;
  /** The interpolated sim seconds of the last frame drawn (between the last two steps). */
  readonly drawnSimTime: number | null;
  readonly order: readonly DogId[];
  readonly dogs: readonly DogSnapshot[];
  readonly toys: readonly ToySnapshot[];
}

export interface DevReadout {
  readonly version: typeof SNAPSHOT_VERSION;
  snapshot(): DevSnapshot;
}

declare global {
  interface Window {
    /** Present only while dev mode is on (src/dev/snapshot.ts). */
    ninchendogsDev?: DevReadout;
  }
}

/** A deep plain copy, so nothing the caller does can reach live state. */
const plain = <T>(value: T): T => (value === undefined ? value : (JSON.parse(JSON.stringify(value)) as T));

export function takeSnapshot(hooks: DevHooks): DevSnapshot {
  const world = hooks.world();
  const probe = hooks.view()?.debug.probe() ?? null;
  const drawnDogs = new Map((probe?.dogs ?? []).map((d) => [d.dog, d]));
  const dogs = world.order.flatMap((id): DogSnapshot[] => {
    const dog = world.dogs[id];
    if (!dog) return [];
    const drawn = drawnDogs.get(id);
    let rest: Omit<DogProbe, 'dog'> | null = null;
    if (drawn) {
      const { dog: _dog, ...others } = drawn;
      rest = others;
    }
    return [{
      id,
      pos: dog.pos,
      heading: dog.heading,
      speed: dog.speed,
      action: dog.action,
      actionStartedAt: dog.actionStartedAt,
      posturePhase: dog.posturePhase,
      posture: dog.posture,
      mood: dog.mood,
      lookAt: dog.lookAt,
      holding: dog.holding,
      petting: dog.petting,
      mind: hooks.mind(id),
      drawn: rest,
    }];
  });
  const toys = (Object.entries(world.toys) as [ToyId, ToyState | undefined][]).flatMap(([id, toy]): ToySnapshot[] => {
    if (!toy) return [];
    return [{
      id,
      state: toy.heldBy ? 'held' : toy.inFlight ? 'flight' : 'resting',
      pos: toy.pos,
      heldBy: toy.heldBy,
      flight: toy.inFlight,
      then: toy.then ?? null,
      sight: toy.sight ?? null,
      drawn: probe?.toys[id] ?? null,
    }];
  });
  return plain({
    version: SNAPSHOT_VERSION,
    at: performance.now(),
    simTime: world.t,
    tick: world.tick,
    drawnSimTime: probe?.simTime ?? null,
    order: world.order,
    dogs,
    toys,
  });
}

/** Offers window.ninchendogsDev for these hooks; returns how to take it away again. */
export function installDevReadout(hooks: DevHooks): () => void {
  const readout: DevReadout = { version: SNAPSHOT_VERSION, snapshot: () => takeSnapshot(hooks) };
  window.ninchendogsDev = readout;
  return () => {
    if (window.ninchendogsDev === readout) delete window.ninchendogsDev;
  };
}
