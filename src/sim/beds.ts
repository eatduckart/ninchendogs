/**
 * Rest turns use the same choices and hold times as an ordinary visit. No
 * extra draws, and a call on the way to a bed leaves that turn for later.
 */
import { perchHeightAt, type HomeLayout } from '../scenes/home/layout';
import { distance, headingTo } from './math';
import { perchEntry, settlePoint } from './navigation';
import { viewerPoint } from './plan';
import type { RoutineEnv } from './routines';
import type { Mind, Routine, SimDog } from './state';
import type { Vec2 } from './types';

type Rest = Extract<Routine, { kind: 'rest' }>;
type Bed = NonNullable<Mind['lastBed']>;
const beds: readonly Bed[] = ['bed-1', 'bed-2'];

export function bedFor(layout: HomeLayout, goal: Vec2 | null): Bed | undefined {
  return goal ? beds.find((id) => layout.spots[id] && distance(layout.spots[id]!, goal) < 0.02) : undefined;
}

function freeBed(id: Bed, env: RoutineEnv): boolean {
  const { layout, others, pack } = env;
  const bed = layout.spots[id], perch = layout.perches?.find((p) => p.spot === id);
  if (!bed || !perch) return false;
  const entry = perchEntry(layout, perch, pack.radius);
  if (!entry) return false;
  return others.every((o) => {
    const r = o.mind.routine;
    if (distance(o.pos, bed) < distance(entry, bed)) return false;
    if (r.kind === 'rest' && (bedFor(layout, r.goal) === id || (r.goal && distance(entry, r.goal) < 2 * pack.radius))) return false;
    return distance(o.pos, entry) >= 2 * pack.radius;
  });
}

export function restTurn(dog: SimDog, env: RoutineEnv, rest: Rest, tired: boolean): Rest {
  const { layout, pack, index } = env;
  const { lastRest, lastBed } = dog.mind;
  if (rest.touching) return rest;
  const onPad = (id: Bed): Rest => {
    const goal = layout.spots[id]!;
    return { ...rest, goal, posture: tired ? 'nap' : 'lie', facing: headingTo(goal, viewerPoint(layout)) };
  };
  if (lastRest === 'floor') {
    const first = lastBed === 'bed-1' ? 1 : lastBed === 'bed-2' ? 0 : index % beds.length;
    const available = [beds[first]!, beds[1 - first]!].find((id) => freeBed(id, env));
    if (available) return onPad(available);
  }
  // A first sleepy visit can still start at the pack's familiar nap spot.
  if (lastRest === 'bed' || (!lastRest && rest.posture === 'nap')) {
    const spot = layout.spots[pack.preferences.napSpot];
    const pad = spot && bedFor(layout, spot);
    if (pad && pad !== lastBed && freeBed(pad, env)) return onPad(pad);
    if (spot && !pad) {
      const seat = layout.perches?.some((p) => p.spot === pack.preferences.napSpot);
      const goal = seat ? spot : settlePoint(spot, pack.radius, layout);
      const facing = seat ? headingTo(goal, viewerPoint(layout)) : spot.facing ?? null;
      return { ...rest, goal, facing, posture: tired || rest.posture === 'nap' ? 'nap' : 'lie' };
    }
  }
  // The first turn, the one after a favourite, or both beds busy. Keep a
  // chosen rug spot. On a seat, come down to the rug before resting again.
  const rug = layout.spots.rug;
  const onRug = rest.goal && distance(rest.goal, rug) < 0.42;
  const goal = onRug ? rest.goal : perchHeightAt(layout, dog.pos) > 0 ? settlePoint(rug, pack.radius, layout) : null;
  return { ...rest, goal, facing: goal ? headingTo(goal, viewerPoint(layout)) : rest.goal ? null : rest.facing };
}

export function restMemory(r: Rest, pos: Vec2, layout: HomeLayout, favourite: Vec2 | undefined): Pick<Mind, 'lastRest' | 'lastBed'> {
  const id = bedFor(layout, pos);
  if (id) return { lastRest: 'bed', lastBed: id };
  const chosen = r.goal && favourite && distance(r.goal, favourite) < 0.06 && distance(pos, favourite) < 0.1;
  return { lastRest: chosen ? 'favourite' : 'floor' };
}

/** Separate resting spots, though the edge of the sunbeam is close to the
 * first pad. A dog leaving the pad still needs a clear step onto the floor. */
export function besideBed(dog: SimDog, other: SimDog, layout: HomeLayout): 'pad' | 'sun' | null {
  const sun = layout.spots.sunbeam, pad = layout.spots['bed-1'];
  if (!pad || distance(pad, sun) > 0.7) return null;
  const bySun = (d: SimDog) => distance(d.pos, sun) < 0.08 && d.mind.routine.kind === 'rest' &&
    bedFor(layout, d.mind.routine.goal) === undefined;
  if (bySun(dog) && distance(other.pos, pad) < 0.4) return 'sun';
  if (bySun(other) && distance(dog.pos, pad) < 0.4) return 'pad';
  return null;
}
