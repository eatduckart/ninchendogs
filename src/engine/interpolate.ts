/**
 * Pure helpers that turn two fixed-step sim states into the pose drawn this frame.
 * Heading convention (src/sim/types.ts): forward = (sin h, cos h) in (x, z); h = 0 faces the camera.
 */
import type { DogState, Vec2 } from '../sim/types';

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Shortest signed turn from one angle to another, in (-PI, PI]. */
export function angleDelta(from: number, to: number): number {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

/** Interpolates along the shorter way round, so a heading never spins through the long side. */
export function lerpAngle(from: number, to: number, t: number): number {
  return from + angleDelta(from, to) * t;
}

/** Alpha from the fixed-step loop, made safe: anything odd draws the newest state. */
export function safeAlpha(alpha: number): number {
  return Number.isFinite(alpha) ? Math.min(1, Math.max(0, alpha)) : 1;
}

export function lerpVec2(a: Vec2, b: Vec2, t: number): Vec2 {
  return { x: lerp(a.x, b.x, t), z: lerp(a.z, b.z, t) };
}

/**
 * Babylon yaw (rotation.y) for a root whose child faces -Z, so that it faces the sim heading.
 * Babylon's Y rotation by r maps (0, 0, -1) to (-sin r, 0, -cos r); with r = h + PI that is
 * (sin h, 0, cos h), the sim's forward.
 */
export const yawForHeading = (heading: number): number => heading + Math.PI;

export interface DogPose {
  readonly x: number;
  readonly z: number;
  readonly heading: number;
  readonly speed: number;
}

/** A dog that just appeared has no previous state: draw the current one as it is. */
export function interpolateDog(prev: DogState | undefined, curr: DogState, alpha: number): DogPose {
  const from = prev ?? curr;
  const t = safeAlpha(alpha);
  return {
    x: lerp(from.pos.x, curr.pos.x, t),
    z: lerp(from.pos.z, curr.pos.z, t),
    heading: lerpAngle(from.heading, curr.heading, t),
    speed: Math.max(0, lerp(from.speed, curr.speed, t)),
  };
}

/** Steps smaller than these never read as going to and fro (radians, about one degree; metres, half a millimetre). */
const TURN_RAD = 0.0175;
const STEP_M = 0.0005;
/** Anything further than this in one step is a dog put somewhere else, not one that moved (metres; radians). */
const PLACED_M = 0.05;
const PLACED_RAD = 0.5;
/** Over how many steps of the sim its place and heading are averaged, and how long it takes to be drawn as ever again. */
const STEADY_STEPS = 4;
const STEADY_EASE_S = 16 / 60;
const STEADY_S = STEADY_STEPS / 60;

interface Spot { readonly t: number; readonly x: number; readonly z: number; readonly heading: number }

function meanSpot(spots: readonly Spot[]): Omit<Spot, 't'> {
  const mean = (of: (s: Spot) => number): number => spots.reduce((sum, s) => sum + of(s), 0) / spots.length;
  return { x: mean((s) => s.x), z: mean((s) => s.z), heading: mean((s) => s.heading) };
}

/** Whether the second of two steps in a row goes back on the first, in its turn or in its way. */
function goesBack(a: Spot, b: Spot, c: Spot): boolean {
  const turn = b.heading - a.heading, next = c.heading - b.heading;
  if (turn * next < 0 && Math.min(Math.abs(turn), Math.abs(next)) > TURN_RAD) return true;
  const x = b.x - a.x, z = b.z - a.z, nx = c.x - b.x, nz = c.z - b.z;
  return x * nx + z * nz < 0 && Math.min(Math.hypot(x, z), Math.hypot(nx, nz)) > STEP_M;
}

/**
 * One dog's pose as drawn. Held up on its way, a dog can choose the other side at each step of the sim, and its place
 * and heading go to and fro, sixty times a second: drawn as it is, its outline shimmers. Once a step goes back on the
 * last one, it is drawn at the average of its last few steps (about a fortieth of a second behind as it moves off), then
 * eased back. Until then, and after, it is drawn as ever. Give it the times of the two steps drawn between.
 */
export function poseSteadier(): (prevT: number, currT: number, prev: DogState | undefined, curr: DogState, alpha: number) => DogPose {
  let spots: Spot[] = [];
  let backAt = -Infinity;
  const add = (t: number, dog: DogState): void => {
    const last = spots.at(-1);
    if (last && Math.abs(t - last.t) < 1e-6) return;
    const heading = last ? last.heading + angleDelta(last.heading, dog.heading) : dog.heading;
    const spot = { t, x: dog.pos.x, z: dog.pos.z, heading };
    // A new session, a long wait or a dog put somewhere else: nothing before it counts.
    const fresh = !last || t < last.t || t - last.t > STEADY_S + 1e-6
      || Math.hypot(spot.x - last.x, spot.z - last.z) > PLACED_M || Math.abs(heading - last.heading) > PLACED_RAD;
    if (fresh) [spots, backAt] = [[], -Infinity];
    const before = spots.at(-2);
    if (before && last && goesBack(before, last, spot)) backAt = t;
    spots = [...spots, spot].slice(-STEADY_STEPS - 1);
  };
  return (prevT, currT, prev, curr, alpha) => {
    if (spots.at(-1)?.t !== currT) {
      if (prev) add(prevT, prev);
      add(currT, curr);
    }
    const plain = interpolateDog(prev, curr, alpha), share = Math.min(1, 1 - (currT - backAt - STEADY_S) / STEADY_EASE_S);
    if (!(share > 1e-6)) return plain;
    const from = meanSpot(spots.slice(0, -1).slice(-STEADY_STEPS)), to = meanSpot(spots.slice(-STEADY_STEPS)), k = safeAlpha(alpha);
    return {
      ...plain,
      x: lerp(plain.x, lerp(from.x, to.x, k), share),
      z: lerp(plain.z, lerp(from.z, to.z, k), share),
      heading: lerpAngle(plain.heading, lerp(from.heading, to.heading, k), share),
    };
  };
}
