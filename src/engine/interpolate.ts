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

/** Turns smaller than this from one step to the next never read as going to and fro (radians, about one degree). */
const TO_AND_FRO_RAD = 0.0175;
/** How long it takes, once a heading no longer goes to and fro, to be drawn as ever again (seconds). */
const STEADY_EASE_S = 8 / 60;

/**
 * One dog's heading as drawn. Held up on its way, a dog can choose the other side at each step of the sim and its
 * heading go to and fro, sixty times a second: drawn as it is, its outline shimmers. When a step turns back the last
 * one, it is drawn midway between the two, then eased back, so that it neither shimmers nor jumps as the dog moves off.
 * Every other turn is drawn as ever. Give it the times of the two steps drawn between.
 */
export function headingSteadier(): (prevT: number, currT: number, from: number, to: number, alpha: number) => number {
  let last: { readonly t: number; readonly turn: number; readonly midway: number } | null = null;
  return (prevT, currT, from, to, alpha) => {
    if (!last || last.t !== currT) {
      const turn = angleDelta(from, to), was = last;
      // (A slow picture can skip a step: then the two turns are not neighbours, and it goes on as it was.)
      const follows = was !== null && Math.abs(was.t - prevT) < 1e-6;
      const back = was !== null && Math.abs(turn) > TO_AND_FRO_RAD && Math.abs(was.turn) > TO_AND_FRO_RAD
        && (follows ? Math.sign(turn) !== Math.sign(was.turn) : was.midway === 1);
      const eased = was !== null && currT > was.t ? Math.max(0, was.midway - (currT - was.t) / STEADY_EASE_S) : 0;
      last = { t: currT, turn, midway: back ? 1 : eased };
    }
    return lerpAngle(from, to, lerp(safeAlpha(alpha), 0.5, last.midway));
  };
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
