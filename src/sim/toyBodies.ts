/**
 * Toys as bodies on the floor that dogs keep clear of, and the nudge that clears a toy from a dog's
 * way. Pure geometry; no state. stepWorld passes these to each dog's steering along with the other
 * dogs (navigation footprintsAllow): a dog may stand, turn or move beside them, and step back or turn
 * away from one it already touches, but never step further into one.
 *
 * - A toy lying on the floor is a small body (restingToyBodies) that every dog but the one fetching
 *   it walks round rather than over, the one it has just set down at its chin included.
 * - Held up right beside a toy for TOY_NUDGE_S (a toy lying across its way, by its bowl or in a
 *   corner), a dog noses it aside: the toy rolls a short way to clear floor off the dog's way
 *   (nudgeFlight), as a short, low flight that every dog keeps clear of. So no dog ever stands, eats
 *   or walks over a toy.
 * - A tossed toy stays in the player's sight (sightBodies): from the toss until SIGHT_AFTER_S after
 *   it lands, the floor between it and the camera, as far out as a dog standing there would hide it,
 *   is a body every dog but the one fetching it keeps out of.
 */
import type { ToyId } from '../game/ids';
import { perchHeightAt, type HomeLayout } from '../scenes/home/layout';
import { clearance, FOOTPRINT_GAP_M, type Footprint, type Placed } from './footprint';
import { distance, headingTo } from './math';
import { reachablePoint, type Neighbour } from './navigation';
import { EAR_M, PATH_CLEAR_M, pathClearance, SIGHT_HEADROOM_M, SIGHT_SIDE_M, sightReach, TOY_REACH_M, toyMiddle } from './tossPath';
import { restsAt } from './tossArc';
import type { ToyFlight, ToyState, Vec2 } from './types';

/** A toy lying on the floor, as a body: as far round as the longest toy reaches. */
export const RESTING_TOY: Footprint = { front: 0, rear: 0, halfWidth: TOY_REACH_M };

/** Right beside a toy: within this of the gap footprints keep (navigation steering stops a dog there). */
const TOY_BESIDE_M = 0.02;

/**
 * Held up this long right beside a toy, a dog noses it out of its way: well before a dog held short
 * of a goal settles where it is (plan STUCK_S) or gives up (GIVE_UP_S), so the toy, not the dog, gives way.
 */
export const TOY_NUDGE_S = 0.75;

/** How far a nudged toy rolls (the nearest clear distance is taken), how long it takes and how high it bobs. */
const NUDGE_STEPS_M = [0.3, 0.45, 0.6] as const;
export const NUDGE_S = 0.45;
const NUDGE_ARC_M = 0.03;
/** Ways a nudged toy may roll, in degrees from the way the dog is going: to the side first, the side it lies on before the other. */
const NUDGE_TURNS_DEG = [90, 60, 120, 30, 150] as const;

/** Each toy lying on the floor (not held, not in the air) as a small body, except the one `fetching`. */
export function restingToyBodies(toys: Readonly<Partial<Record<ToyId, ToyState>>>, fetching: ToyId | null): Neighbour[] {
  const out: Neighbour[] = [];
  for (const key of Object.keys(toys).sort() as ToyId[]) {
    const toy = toys[key];
    if (!toy || toy.heldBy !== null || toy.inFlight || key === fetching) continue;
    out.push({ pos: toy.pos, radius: 0, heading: 0, footprint: RESTING_TOY });
  }
  return out;
}

/** Whether a toy lying at `at` is right beside (or under) the dog `self`. */
export const besideToy = (self: Placed, at: Vec2): boolean =>
  clearance(self, { pos: at, heading: 0, footprint: RESTING_TOY }) < FOOTPRINT_GAP_M + TOY_BESIDE_M;

/**
 * Where a toy lying at `toy`, right beside the dog `pusher` that is held up going `way` (a heading),
 * rolls when that dog noses it aside, as a flight starting `now`: to the side of the dog's way (the
 * side it already lies on first), the shortest of NUDGE_STEPS_M that ends on floor a dog of `radius`
 * can reach, out of the dog's way ahead, PATH_CLEAR_M clear of every dog, along a way that never
 * comes nearer the pusher than the toy already is and keeps PATH_CLEAR_M from every `other` dog. Null
 * when there is no such spot (the dog's routine then gives up in time, as with any hold).
 */
export function nudgeFlight(
  toy: Vec2, pusher: Placed, way: number, others: readonly Placed[], radius: number, layout: HomeLayout, now: number,
): ToyFlight | null {
  const fx = Math.sin(way), fz = Math.cos(way);
  const side = (toy.x - pusher.pos.x) * fz - (toy.z - pusher.pos.z) * fx >= 0 ? 1 : -1;
  const now0 = pathClearance(toy, toy, [pusher]);
  const lane = pusher.footprint.halfWidth + TOY_REACH_M + FOOTPRINT_GAP_M;
  for (const step of NUDGE_STEPS_M) {
    for (const turn of NUDGE_TURNS_DEG) {
      for (const sign of [side, -side]) {
        // Turned toward the side `sign` of the dog's way (the sign the side test above gives).
        const heading = way + (sign * turn * Math.PI) / 180;
        const spot = reachablePoint({ x: toy.x + Math.sin(heading) * step, z: toy.z + Math.cos(heading) * step }, radius, layout);
        if (distance(spot, toy) < 0.2) continue;
        const dx = spot.x - pusher.pos.x, dz = spot.z - pusher.pos.z;
        const ahead = dx * fx + dz * fz, across = Math.abs(dx * fz - dz * fx);
        if (ahead > 0 && across < lane) continue;
        if (pathClearance(spot, spot, [pusher]) < PATH_CLEAR_M || pathClearance(toy, spot, [pusher]) < now0 - 1e-6) continue;
        if (pathClearance(toy, spot, others) < PATH_CLEAR_M) continue;
        const base = perchHeightAt(layout, spot);
        return { from: toy, to: spot, startedAt: now, duration: NUDGE_S, height: perchHeightAt(layout, toy) - base, arc: NUDGE_ARC_M };
      }
    }
  }
  return null;
}

/** A tossed toy stays in the player's sight this long after it lands. */
export const SIGHT_AFTER_S = 1.5;
/**
 * Half the width of the floor kept clear between a tossed toy and the camera, beyond a dog's own body
 * (which steering adds): its ears and the side room of tossPath hiddenBehindDog, so a dog that keeps
 * out of it never hides the toy.
 */
export const SIGHT_HALF_WIDTH_M = EAR_M + SIGHT_SIDE_M;

/**
 * Each tossed toy still in the player's sight (ToyState.sight), as a body on the floor for a dog
 * whose head and ears reach `top` above the floor: from where it lands toward the camera, as far as the
 * line of sight to it is lower than that dog's top (with SIGHT_HEADROOM_M to spare),
 * SIGHT_HALF_WIDTH_M wide each side; the floor where a dog would hide it (tossPath hiddenBehindDog).
 * Not for the toy `fetching` (that dog is going to it), nor a toy a dog holds.
 */
export function sightBodies(
  toys: Readonly<Partial<Record<ToyId, ToyState>>>, now: number, top: number, fetching: ToyId | null, layout: HomeLayout,
): Neighbour[] {
  const out: Neighbour[] = [];
  for (const key of Object.keys(toys).sort() as ToyId[]) {
    const toy = toys[key];
    const sight = toy?.sight;
    if (!toy || !sight || sight.until <= now || toy.heldBy !== null || key === fetching) continue;
    const at = restsAt(toy);
    const eye = { x: sight.eye.x, z: sight.eye.z };
    const run = distance(at, eye);
    const length = Math.min(run, sightReach(at, toyMiddle(perchHeightAt(layout, at)), sight.eye, top + SIGHT_HEADROOM_M));
    out.push({ pos: at, radius: 0, heading: run > 1e-9 ? headingTo(at, eye) : 0, footprint: { front: length, rear: 0, halfWidth: SIGHT_HALF_WIDTH_M } });
  }
  return out;
}
