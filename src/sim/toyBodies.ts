/**
 * The shapes of floor toys and the nudge that clears a toy from a dog's way.
 *
 * - With G22's walk-on option, a toy lying on the floor is a steering hint. A dog steps clear
 *   to settle or makes space with its nose at a bowl or beside the player.
 * - In walk-round a toy lying on the floor is a small body (restingToyBodies) that every dog but
 *   the one fetching it walks round, the one it has just set down included.
 * - In walk-round, held up beside a toy in front of its muzzle for TOY_NUDGE_S (a toy across its
 *   way, by its bowl or in a corner), a dog noses it aside: it steps up to the toy until its nose is just
 *   short of it, lowers its nose to it with its pickup reach-down, and as its nose meets the toy (the
 *   clip's contact) the toy rolls (or slides) a short way along the floor, on from its nose and to the
 *   side, to clear floor off the dog's way (nudgeFlight), never tumbling, as a short flight every dog
 *   keeps clear of (world.ts starts it, brain.ts carries it out). So no dog ever stands, eats or walks
 *   over a toy in that mode. Both modes protect the toy just set down, so a dog never pushes away
 *   what it has just let go of.
 * - A tossed toy stays in the player's sight (sightBodies): from the toss until SIGHT_AFTER_S after
 *   it lands, the floor between it and the camera, as far out as a dog standing there would hide it,
 *   is a body every dog but the one fetching it keeps out of.
 * - While a tossed toy is in the air, the floor where a dog would be seen behind it or in front of it
 *   on screen (flightSightBodies) is a body every dog keeps out of, the one fetching it too until the
 *   toy is nearly down: so a dog that moves during the flight never has the toy drawn over it.
 */
import { TOY_IDS, type ToyId } from '../game/ids';
import { perchHeightAt, type HomeLayout } from '../scenes/home/layout';
import { clearance, closestPair, FOOTPRINT_GAP_M, MUZZLE_M, pointClearance, type Footprint, type Placed } from './footprint';
import { angleDelta, distance, headingTo } from './math';
import { reachablePoint, type Neighbour } from './navigation';
import {
  clearOfProps, EAR_M, PATH_CLEAR_M, pathClearance, propVolumes, SCREEN_MARGIN_M, SIGHT_HEADROOM_M, SIGHT_SIDE_M, sightReach, TOY_GAP_M, TOY_REACH_M,
  TOY_SIZE_M, toyMiddle, type LyingToy,
} from './tossPath';
import { arcFloorPoint, arcLift, flightShare, restsAt } from './tossArc';
import type { ToyFlight, ToyState, Vec2, Vec3 } from './types';

/** Only toys at rest. A promised landing is still governed by the flight and sight checks. */
export interface FloorToy extends LyingToy { readonly id: ToyId }

export function floorToys(toys: Readonly<Partial<Record<ToyId, ToyState>>>): FloorToy[] {
  const out: FloorToy[] = [];
  for (const id of TOY_IDS) {
    const toy = toys[id];
    if (toy && toy.heldBy === null && !toy.inFlight) out.push({ id, pos: toy.pos, reach: TOY_SIZE_M[id] });
  }
  return out;
}

/** A toy lying on the floor, as a body: as far round as the longest toy reaches. */
export const RESTING_TOY: Footprint = { front: 0, rear: 0, halfWidth: TOY_REACH_M };

/** Right beside a toy: within this of the gap footprints keep (navigation steering stops a dog there). */
const TOY_BESIDE_M = 0.02;

/**
 * Held up this long right beside a toy, a dog noses it out of its way: well before a dog held short
 * of a goal settles where it is (plan STUCK_S) or gives up (GIVE_UP_S), so the toy, not the dog, gives way.
 */
export const TOY_NUDGE_S = 0.75;

/** How far a nudged toy rolls (the nearest clear distance is taken) and how long it takes, along the floor. */
const NUDGE_STEPS_M = [0.3, 0.45] as const;
export const NUDGE_S = 0.45;
/** The most a nudged toy turns off straight on from the dog's nose. */
export const NUDGE_TURN_MAX_DEG = 60;
/** Ways a nudged toy may roll, in degrees off straight on from the dog's nose: well to the side first (out of its way), the side it lies on before the other. */
const NUDGE_TURNS_DEG = [NUDGE_TURN_MAX_DEG, 30, 0] as const;

/** The toys a dog does not walk round: the one it is fetching, and one it is nosing aside. */
type Own = ToyId | readonly (ToyId | null)[] | null;
const isOwn = (key: ToyId, own: Own): boolean => (Array.isArray(own) ? own.includes(key) : key === own);

/**
 * Each toy lying on the floor (not held, not in the air) as a small body, except the dog's own (`own`:
 * the one it is fetching, or nosing aside). For a dog in a game with a toy (`playing`), each is only as
 * wide round as the toy itself (tossPath TOY_SIZE_M) and only its paws and body walk round it, its head
 * passing over it (navigation Neighbour.paws): so a dog going after a toss is never held up, turning or
 * treading on the spot, by the toys lying near it.
 */
export function restingToyBodies(toys: Readonly<Partial<Record<ToyId, ToyState>>>, own: Own, playing = false): Neighbour[] {
  const out: Neighbour[] = [];
  for (const key of Object.keys(toys).sort() as ToyId[]) {
    const toy = toys[key];
    if (!toy || toy.heldBy !== null || toy.inFlight || isOwn(key, own)) continue;
    out.push(playing
      ? { pos: toy.pos, radius: 0, heading: 0, footprint: { front: 0, rear: 0, halfWidth: TOY_SIZE_M[key] }, toy: true, paws: true }
      : { pos: toy.pos, radius: 0, heading: 0, footprint: RESTING_TOY, toy: true });
  }
  return out;
}

/** Whether a toy lying at `at` is right beside (or under) the dog `self`. */
export const besideToy = (self: Placed, at: Vec2): boolean =>
  clearance(self, { pos: at, heading: 0, footprint: RESTING_TOY }) < FOOTPRINT_GAP_M + TOY_BESIDE_M;

/**
 * A dog noses aside only a toy lying within this of straight ahead of it (seen from its middle): in
 * front of its nose or beside its head, which it turns to as it steps up to the toy (never one by its
 * shoulder, its flank or behind it).
 */
export const NUDGE_FRONT_RAD = Math.PI / 3;

/** Whether a toy lying at `at` is in front of the dog `self` or beside its head, where it noses toys aside (NUDGE_FRONT_RAD). */
export const beforeMuzzle = (self: Placed, at: Vec2): boolean =>
  Math.abs(angleDelta(self.heading, headingTo(self.pos, at))) <= NUDGE_FRONT_RAD;

/** How far into a long toy the nose may come before it moves (a round one is met at its edge). */
const NUDGE_NOSE_IN_M = 0.05;
/**
 * How far short of a toy's middle a dog's grip stops as it noses the toy aside: the nose (MUZZLE_M past
 * the grip) then meets the toy at its edge, or a little way in from the end of a long one.
 */
export const nudgeNoseGap = (toy: ToyId): number => MUZZLE_M + Math.min(TOY_SIZE_M[toy], NUDGE_NOSE_IN_M);
/** At the reach's contact the grip may be this much further off than nudgeNoseGap (the reach eases short) and the nose still meets the toy. */
export const NUDGE_MEET_M = 0.03;
/** ...and the toy lies within this of straight ahead of the grip. */
export const NUDGE_AHEAD_RAD = (30 * Math.PI) / 180;

/** Whether the nose of a dog whose grip is at `grip`, facing `heading`, meets `toy` lying at `at` (it moves only then). */
export function noseMeets(grip: Vec2, heading: number, toy: ToyId, at: Vec2): boolean {
  const d = distance(grip, at);
  if (d > nudgeNoseGap(toy) + NUDGE_MEET_M) return false;
  return d < 0.02 || Math.abs(angleDelta(heading, headingTo(grip, at))) <= NUDGE_AHEAD_RAD;
}

/**
 * Where a toy lying at `toy`, by the muzzle of the dog `pusher` that is held up going `way` (a
 * heading), rolls (or, a long one, slides: `motion`) when that dog noses it aside, as a flight starting
 * `now`: pushed on away from the dog's nose, straight on or turned up to NUDGE_TURN_MAX_DEG to either
 * side (the side of the dog's way it already lies on first), never back toward the dog's tail along the
 * way it faces, the shortest of NUDGE_STEPS_M that ends on floor a dog of `radius` can reach (no further
 * than the step), out of the dog's way ahead, PATH_CLEAR_M clear of every dog and TOY_GAP_M clear of
 * every other toy lying out (`toys`), along a way that never comes nearer the pusher than the toy
 * already is (so never round under its chin or along its flank) and keeps PATH_CLEAR_M from every
 * `other` dog. With `reserve`, the roll makes space for the whole pose at a bowl or beside the
 * player. Returns null when there is no such spot.
 */
export function nudgeFlight(
  toy: Vec2, pusher: Placed, way: number, others: readonly Placed[], radius: number, layout: HomeLayout, now: number,
  motion: 'roll' | 'slide' = 'slide', toys: readonly LyingToy[] = [], reach = TOY_REACH_M, reserve?: Placed,
): ToyFlight | null {
  const fx = Math.sin(way), fz = Math.cos(way);
  const hx = Math.sin(pusher.heading), hz = Math.cos(pusher.heading);
  const side = (toy.x - pusher.pos.x) * fz - (toy.z - pusher.pos.z) * fx >= 0 ? 1 : -1;
  const now0 = Math.max(0, pathClearance(toy, toy, [pusher]));
  const lane = pusher.footprint.halfWidth + TOY_REACH_M + FOOTPRINT_GAP_M;
  // Away from the nose: from the tip of its muzzle (or straight on, a toy right at it) to the toy.
  const nose = { x: pusher.pos.x + Math.sin(pusher.heading) * (pusher.footprint.front + pusher.footprint.halfWidth), z: pusher.pos.z + Math.cos(pusher.heading) * (pusher.footprint.front + pusher.footprint.halfWidth) };
  const push = distance(nose, toy) > 0.02 ? headingTo(nose, toy) : pusher.heading;
  for (const step of NUDGE_STEPS_M) {
    for (const turn of NUDGE_TURNS_DEG) {
      for (const sign of turn === 0 ? [1] : [side, -side]) {
        const heading = push + (sign * turn * Math.PI) / 180;
        const spot = reachablePoint({ x: toy.x + Math.sin(heading) * step, z: toy.z + Math.cos(heading) * step }, radius, layout);
        const length = distance(spot, toy);
        if (length < 0.2 || length > step + 0.05) continue;
        // (A spot the floor's edge moved aside is still no more than NUDGE_TURN_MAX_DEG off straight on from its nose.)
        if (Math.abs(angleDelta(push, headingTo(toy, spot))) > (NUDGE_TURN_MAX_DEG * Math.PI) / 180 + 1e-9) continue;
        // Never back toward the dog's tail along the way it faces: a push of the nose moves a toy on, never past its chest.
        if ((spot.x - toy.x) * hx + (spot.z - toy.z) * hz < -1e-9) continue;
        const dx = spot.x - pusher.pos.x, dz = spot.z - pusher.pos.z;
        const ahead = dx * fx + dz * fz, across = Math.abs(dx * fz - dz * fx);
        if (reserve ? pointClearance(spot, reserve) < reach + FOOTPRINT_GAP_M : ahead > 0 && across < lane) continue;
        if (pathClearance(spot, spot, [pusher]) < PATH_CLEAR_M || pathClearance(toy, spot, [pusher]) < now0 - 1e-6) continue;
        if (pathClearance(toy, spot, others) < PATH_CLEAR_M) continue;
        if (toys.some((t) => closestPair(toy, spot, t.pos, t.pos).distance < reach + t.reach + TOY_GAP_M)) continue;
        const base = perchHeightAt(layout, spot);
        const flight = { from: toy, to: spot, startedAt: now, duration: NUDGE_S, height: perchHeightAt(layout, toy) - base, arc: 0, motion };
        // Never into a bowl, the basket, a bed's rim or the sofa on its way.
        if (!clearOfProps(flight, base, reach, propVolumes(layout))) continue;
        return flight;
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
  toys: Readonly<Partial<Record<ToyId, ToyState>>>, now: number, top: number, own: Own, layout: HomeLayout,
): Neighbour[] {
  const out: Neighbour[] = [];
  for (const key of Object.keys(toys).sort() as ToyId[]) {
    const toy = toys[key];
    const sight = toy?.sight;
    if (!toy || !sight || sight.until <= now || toy.heldBy !== null || isOwn(key, own)) continue;
    const at = restsAt(toy);
    const eye = { x: sight.eye.x, z: sight.eye.z };
    const run = distance(at, eye);
    const length = Math.min(run, sightReach(at, toyMiddle(perchHeightAt(layout, at)), sight.eye, top + SIGHT_HEADROOM_M));
    out.push({ pos: at, radius: 0, heading: run > 1e-9 ? headingTo(at, eye) : 0, footprint: { front: length, rear: 0, halfWidth: SIGHT_HALF_WIDTH_M } });
  }
  return out;
}

/**
 * The dog fetching a tossed toy keeps out of the floor where the toy would be drawn over it (or behind
 * it) until the toy has flown this share of its way: then it is nearly down, and the dog may close in
 * to pick it up where it lands.
 */
export const FETCH_SIGHT_U = 0.8;
/** Points along a whole flight whose lines of sight are kept clear (fewer along what is left of it). */
const FLIGHT_SIGHT_SAMPLES = 32;
/** The longest piece of floor one body covers along a line of sight (each as wide as the toy looks at its far end). */
const SIGHT_PIECE_M = 0.5;

/**
 * The floor a dog whose head and ears reach `top` keeps clear of so that it is never seen overlapping a
 * toy at `at`, `y` metres up and reaching `reach` each way, from a camera at `eye`: the floor under every
 * line of sight from the eye through the toy (or past its edge) where that line is lower than the dog's
 * top (with SIGHT_HEADROOM_M to spare), from where it first dips below it to where it meets the floor
 * beyond the toy. A dog standing there would be drawn behind the toy, or in front of it; one standing
 * anywhere else is clear of it on screen. Each piece is as wide each side as the toy looks there, past
 * the dog's ears and the side room of tossPath hiddenBehindDog.
 */
function sightShadow(at: Vec2, y: number, reach: number, eye: Vec3, top: number, out: Neighbour[]): void {
  const low = y - reach, high = y + reach;
  if (high >= eye.y - 1e-6) return;
  const run = Math.hypot(at.x - eye.x, at.z - eye.z);
  if (run < 1e-6) return;
  // Along each line of sight, 0 at the eye and 1 at the toy: the lowest line dips below the dog's top at
  // `near`, and the highest meets the floor at `far` (beyond the toy).
  const near = Math.max(0, (eye.y - top - SIGHT_HEADROOM_M) / (eye.y - low));
  const far = eye.y / (eye.y - high);
  if (near >= far) return;
  const dx = (at.x - eye.x) / run, dz = (at.z - eye.z) / run;
  const pieces = Math.max(1, Math.ceil(((far - near) * run) / SIGHT_PIECE_M));
  for (let k = 0; k < pieces; k++) {
    const s0 = near + ((far - near) * k) / pieces, s1 = near + ((far - near) * (k + 1)) / pieces;
    const a = { x: eye.x + dx * s0 * run, z: eye.z + dz * s0 * run };
    const length = (s1 - s0) * run;
    out.push({ pos: a, radius: 0, heading: Math.atan2(dx, dz), footprint: { front: length, rear: 0, halfWidth: reach * s1 + SIGHT_HALF_WIDTH_M } });
  }
}

/**
 * Each tossed toy still in the air (or rolling along the floor in the player's view, ToyState.sight),
 * for a dog whose head and ears reach `top` above the floor: the floor where that dog would be seen
 * overlapping it on screen anywhere along what is left of its way (sightShadow, from the camera it was
 * tossed in, which holds still while it is in the air), the toss still to come after a roll back to the
 * hand included. These only shrink as the toy flies, so a dog that moves while it flies is never drawn
 * under it, behind it or in front of it. The dog fetching it (`fetching`) keeps out of them only until
 * FETCH_SIGHT_U of the toss, then closes in. A toy a dog nosed aside (no sight) has none.
 */
export function flightSightBodies(
  toys: Readonly<Partial<Record<ToyId, ToyState>>>, now: number, top: number, fetching: ToyId | null, layout: HomeLayout,
): Neighbour[] {
  const out: Neighbour[] = [];
  for (const key of Object.keys(toys).sort() as ToyId[]) {
    const toy = toys[key];
    const sight = toy?.sight;
    if (!toy || !sight || !toy.inFlight || toy.heldBy !== null) continue;
    const toss = toy.then ?? toy.inFlight;
    const reach = TOY_SIZE_M[key] + SCREEN_MARGIN_M;
    for (const f of toy.then ? [toy.inFlight, toy.then] : [toy.inFlight]) {
      const from = f === toy.inFlight ? Math.max(0, flightShare(f, now)) : 0;
      const to = key === fetching && f === toss ? FETCH_SIGHT_U : 1;
      if (from >= to) continue;
      const base = perchHeightAt(layout, f.to);
      const n = Math.max(1, Math.ceil((to - from) * FLIGHT_SIGHT_SAMPLES));
      for (let i = 0; i <= n; i++) {
        const u = from + ((to - from) * i) / n;
        sightShadow(arcFloorPoint(f, u), base + arcLift(f, u), reach, sight.eye, top, out);
      }
    }
  }
  return out;
}
