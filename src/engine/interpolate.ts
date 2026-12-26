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
/** Over how many steps of the sim its place or heading is averaged, and how long it takes to be drawn as ever again. */
const STEADY_STEPS = 4;
const STEADY_EASE_S = 16 / 60;
const STEADY_S = STEADY_STEPS / 60;

interface Spot { readonly t: number; readonly x: number; readonly z: number; readonly heading: number }

const average = (spots: readonly Spot[], of: (s: Spot) => number): number => spots.reduce((sum, s) => sum + of(s), 0) / spots.length;

/** Whether a step goes back on the one before it. */
const turnsBack = (a: Spot, b: Spot, c: Spot): boolean => (b.heading - a.heading) * (c.heading - b.heading) < 0
  && Math.min(Math.abs(b.heading - a.heading), Math.abs(c.heading - b.heading)) > TURN_RAD;
const stepsBack = (a: Spot, b: Spot, c: Spot): boolean => (b.x - a.x) * (c.x - b.x) + (b.z - a.z) * (c.z - b.z) < 0
  && Math.min(Math.hypot(b.x - a.x, b.z - a.z), Math.hypot(c.x - b.x, c.z - b.z)) > STEP_M;

/** How far along from one spot to the next the nearest point to (x, z) lies, 0 to 1; `still` when they are one spot. */
function along(from: Spot, to: Spot, x: number, z: number, still: number): number {
  const dx = to.x - from.x, dz = to.z - from.z, length = dx * dx + dz * dz;
  return length > 0 ? safeAlpha(((x - from.x) * dx + (z - from.z) * dz) / length) : still;
}

/**
 * One dog's pose as drawn. Held up on its way, a dog can choose the other side at each step of the sim, and its heading
 * and place go to and fro, sixty times a second: drawn as it is, its outline shimmers. Once its heading turns back on the
 * last step, the heading is drawn nearest the average of its last few steps, then eased back; its place likewise, once
 * that goes back. It is always drawn somewhere between the two steps, as ever, so it never leaves its way or goes
 * backward as it moves on. Give it the times of the two steps drawn between.
 */
export function poseSteadier(): (prevT: number, currT: number, prev: DogState | undefined, curr: DogState, alpha: number) => DogPose {
  let spots: Spot[] = [];
  let turnedAt = -Infinity;
  let steppedAt = -Infinity;
  const add = (t: number, dog: DogState): void => {
    const last = spots.at(-1);
    if (last && Math.abs(t - last.t) < 1e-6) return;
    const spot = { t, x: dog.pos.x, z: dog.pos.z, heading: last ? last.heading + angleDelta(last.heading, dog.heading) : dog.heading };
    // A new session, a long wait or a dog put somewhere else: nothing before it counts.
    const fresh = !last || t < last.t || t - last.t > STEADY_S + 1e-6
      || Math.hypot(spot.x - last.x, spot.z - last.z) > PLACED_M || Math.abs(spot.heading - last.heading) > PLACED_RAD;
    if (fresh) [spots, turnedAt, steppedAt] = [[], -Infinity, -Infinity];
    const before = spots.at(-2);
    if (before && last && turnsBack(before, last, spot)) turnedAt = t;
    if (before && last && stepsBack(before, last, spot)) steppedAt = t;
    spots = [...spots, spot].slice(-STEADY_STEPS - 1);
  };
  /** How much of the average to draw so long after a step back: all of it at first, then less and less. */
  const share = (t: number, backAt: number): number => {
    const left = Math.min(1, 1 - (t - backAt - STEADY_S) / STEADY_EASE_S);
    return left > 1e-6 ? left : 0;
  };
  return (prevT, currT, prev, curr, alpha) => {
    if (spots.at(-1)?.t !== currT) {
      if (prev) add(prevT, prev);
      add(currT, curr);
    }
    const plain = interpolateDog(prev, curr, alpha), turn = share(currT, turnedAt), step = share(currT, steppedAt);
    const from = spots.at(-2), to = spots.at(-1);
    if (!from || !to || (turn === 0 && step === 0)) return plain;
    const k = safeAlpha(alpha), earlier = spots.slice(0, -1).slice(-STEADY_STEPS), latest = spots.slice(-STEADY_STEPS);
    const mean = (of: (s: Spot) => number): number => lerp(average(earlier, of), average(latest, of), k);
    const heading = Math.min(Math.max(from.heading, to.heading), Math.max(Math.min(from.heading, to.heading), mean((s) => s.heading)));
    const way = lerp(k, along(from, to, mean((s) => s.x), mean((s) => s.z), k), step);
    return {
      ...plain,
      ...(step > 0 ? { x: lerp(from.x, to.x, way), z: lerp(from.z, to.z, way) } : {}),
      ...(turn > 0 ? { heading: lerpAngle(plain.heading, heading, turn) } : {}),
    };
  };
}
