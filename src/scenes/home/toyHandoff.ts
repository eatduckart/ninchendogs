/**
 * The pure maths of a toy changing hands on screen. The sim hands a toy over at its pickup's or
 * drop's contact; the scene then eases the toy between where it rested and the dog's grip over a
 * few frames, keeps the heading it was carried at when it is set down, and never lets a held toy
 * dip below the floor or the seat under it. No scene, no nodes: only Babylon's maths types.
 */
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Vec2 } from '../../sim/types';
import { perchHeightAt, type HomeLayout } from './layout';

/** How long a toy eases between its resting place and the grip, in sim seconds (about four frames). */
export const HANDOFF_S = 0.07;
/** How far above the ground the lowest point of a held toy always stays. */
export const FLOOR_CLEARANCE_M = 0.0005;
/** At most this many support points per toy, so finding its lowest point is cheap every frame. */
export const SUPPORT_POINTS = 64;

export interface ToyPose {
  readonly pos: Vector3;
  readonly rot: Quaternion;
}

const smoothstep = (u: number): number => u * u * (3 - 2 * u);

/**
 * How far through its handoff a toy is, 0..1 and eased, `elapsed` sim seconds after it changed
 * hands. A clock that went backwards (a new world) counts as done, so a toy never hangs part-way.
 */
export function handoffShare(elapsed: number, seconds = HANDOFF_S): number {
  if (!Number.isFinite(elapsed) || elapsed < 0 || seconds <= 0) return 1;
  return smoothstep(Math.min(1, elapsed / seconds));
}

/** The pose `u` of the way from `from` to `to`: position lerped, rotation slerped the short way. */
export function blendPose(from: ToyPose, to: ToyPose, u: number, out: { pos: Vector3; rot: Quaternion }): void {
  const t = Math.min(1, Math.max(0, u));
  Vector3.LerpToRef(from.pos, to.pos, t, out.pos);
  Quaternion.SlerpToRef(from.rot, to.rot, t, out.rot);
  if (t === 0) out.rot.copyFrom(from.rot);
  else if (t === 1) out.rot.copyFrom(to.rot);
}

const axis = new Vector3();

/**
 * The yaw (rotation about +Y, as in Quaternion.RotationYawPitchRoll) whose resting toy points its
 * long axis (+X) the way this rotation does on the floor plane; +Z when +X stands near upright.
 */
export function yawOf(rot: Quaternion): number {
  Vector3.Right().rotateByQuaternionToRef(rot, axis);
  if (Math.hypot(axis.x, axis.z) > 0.2) return Math.atan2(-axis.z, axis.x);
  Vector3.Forward().rotateByQuaternionToRef(rot, axis);
  return Math.atan2(axis.x, axis.z);
}

const turned = new Vector3();

/**
 * How far to lift a toy at height `posY` with rotation `rot` so its lowest support point stays
 * `clearance` above `groundY`; 0 when it is already clear.
 */
export function floorLift(support: readonly Vector3[], rot: Quaternion, posY: number, groundY: number, clearance = FLOOR_CLEARANCE_M): number {
  let lowest = Infinity;
  for (const p of support) {
    p.rotateByQuaternionToRef(rot, turned);
    lowest = Math.min(lowest, turned.y);
  }
  if (!Number.isFinite(lowest)) return 0;
  return Math.max(0, groundY + clearance - (posY + lowest));
}

/**
 * The real surface under a point: the top of a perch's seat or pad inside its rectangle, else the
 * floor. Never the hop curve a dog's centre follows across a perch's band (perchHeightAt).
 */
export function surfaceUnder(layout: HomeLayout, p: Vec2): number {
  let top = 0;
  for (const perch of layout.perches ?? []) {
    if (!layout.spots[perch.spot]) continue;
    if (p.x >= perch.minX && p.x <= perch.maxX && p.z >= perch.minZ && p.z <= perch.maxZ) top = Math.max(top, perch.height);
  }
  return top;
}

/**
 * What a held or easing toy keeps its lowest point above: the footing of the dog holding it or
 * handing it over (the dog is drawn standing at perchHeightAt of its centre, so nothing in its mouth
 * goes lower than its paws), else the real surface under the toy itself.
 */
export function toyGround(layout: HomeLayout, at: Vec2, holderAt: Vec2 | null): number {
  return holderAt ? perchHeightAt(layout, holderAt) : surfaceUnder(layout, at);
}

/**
 * Up to `max` points that stand in for a toy's shape when finding its lowest point: the extreme
 * point in each of 26 directions (the faces, edges and corners of a cube), then an even sample of
 * the rest. Points are in the toy's own space.
 */
export function pickSupport(points: readonly Vector3[], max = SUPPORT_POINTS): Vector3[] {
  const chosen = new Set<Vector3>();
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dz = -1; dz <= 1; dz++) {
        if (dx === 0 && dy === 0 && dz === 0) continue;
        let best: Vector3 | null = null, bestDot = -Infinity;
        for (const p of points) {
          const dot = p.x * dx + p.y * dy + p.z * dz;
          if (dot > bestDot) { best = p; bestDot = dot; }
        }
        if (best && chosen.size < max) chosen.add(best);
      }
    }
  }
  const room = max - chosen.size;
  if (room > 0 && points.length > 0) {
    const stride = Math.max(1, Math.floor(points.length / room));
    for (let i = 0; i < points.length && chosen.size < max; i += stride) chosen.add(points[i]);
  }
  return [...chosen].map((p) => p.clone());
}
