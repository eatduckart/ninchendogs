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
