/**
 * Small planar helpers. Heading follows src/sim/types: forward = (sin h, cos h) in (x, z), and
 * h = 0 faces the camera, so the heading that looks from a toward b is atan2(dx, dz).
 */
import type { Vec2 } from './types';

export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

export const distance = (a: Vec2, b: Vec2): number => Math.hypot(a.x - b.x, a.z - b.z);

export const headingTo = (from: Vec2, to: Vec2): number => Math.atan2(to.x - from.x, to.z - from.z);

export const forwardOf = (heading: number): Vec2 => ({ x: Math.sin(heading), z: Math.cos(heading) });

const wrapAngle = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** Signed shortest turn from one heading to another, in (-pi, pi]. */
export const angleDelta = (from: number, to: number): number => Math.atan2(Math.sin(to - from), Math.cos(to - from));

/** Turns at most `maxStep` radians toward `target`, so headings never snap. */
export function turnToward(heading: number, target: number, maxStep: number): number {
  return wrapAngle(heading + clamp(angleDelta(heading, target), -maxStep, maxStep));
}

/** A point `metres` in front of a body. */
export function ahead(pos: Vec2, heading: number, metres: number): Vec2 {
  return { x: pos.x + Math.sin(heading) * metres, z: pos.z + Math.cos(heading) * metres };
}

export const isFiniteVec = (v: Vec2): boolean => Number.isFinite(v.x) && Number.isFinite(v.z);
