/**
 * A dog's footprint on the floor plane: an oriented capsule (a segment along its heading, widened
 * by half its body's width). Dogs are long: the muzzle sits about the grip reach ahead of the
 * centre and the rump about the navigation radius behind it, so a circle round the centre lets one
 * dog's head into another's body when it comes up from behind. Every size here is derived from
 * pack data that already exists, so no pack needs new fields. Pure geometry; no state.
 */
import type { DogPack } from '../dogs/types';
import { clamp } from './math';
import type { Vec2 } from './types';

/** How far ahead of the dog's centre its carry grip sits at a pickup's or drop's contact. */
export const gripReach = (pack: DogPack): number => pack.gripReachM ?? pack.radius * 1.1;

/** Half the body's width, as a share of the navigation radius (a chest about one radius across). */
export const HALF_WIDTH_SHARE = 0.5;
/** The nose reaches this far past the carry grip. */
export const MUZZLE_M = 0.03;
/** A carried toy reaches this far past the carry grip (the toys are 7 to 9 cm across). */
export const CARRY_M = 0.05;
/**
 * The gap two footprints keep. It is larger than the step a footprint grows by when a toy is
 * picked up (CARRY_M - MUZZLE_M), so a pickup never grows a muzzle into a neighbour that kept it.
 */
export const FOOTPRINT_GAP_M = 0.03;

/**
 * Between two dogs, each one's head keeps this much more room ahead of its footprint's nose than the
 * footprints alone keep (body to body stays FOOTPRINT_GAP_M). The head as drawn reaches past the
 * footprint's nose by about 3 cm standing, walking or trotting (6 cm at the most, mid-stride), more as it
 * sets a toy down or sniffs (SNIFF_REACH_M), and it is wider there than the muzzle the footprint ends in:
 * so two noses keep FOOTPRINT_GAP_M + 2 HEAD_ROOM_M apart, and a nose FOOTPRINT_GAP_M + HEAD_ROOM_M from
 * another dog's body, and heads never meet as drawn (keepApart.test.ts measures the drawn reach).
 */
export const HEAD_ROOM_M = 0.06;
/** How much further a sniffing head reaches than a standing one (its nose down at the floor ahead). */
export const SNIFF_REACH_M = 0.05;
/** A dog's footprint as another dog keeps clear of it: its head given HEAD_ROOM_M more room, and `extra` (a sniff) on top. */
export const withHeadRoom = (fp: Footprint, extra = 0): Footprint => ({ ...fp, front: fp.front + HEAD_ROOM_M + extra });

export interface Footprint {
  /** Where the capsule's core segment ends ahead of the centre, along the heading (m). */
  readonly front: number;
  /** Where it ends behind the centre (m). */
  readonly rear: number;
  /** The capsule's radius round that segment: half the body's width (m). */
  readonly halfWidth: number;
}

/**
 * The pack's footprint: the front of the capsule reaches the nose (the grip reach plus MUZZLE_M,
 * or plus CARRY_M while a toy is carried), the back reaches the rump one navigation radius behind
 * the centre, and the width is HALF_WIDTH_SHARE of the radius each side.
 */
export function footprint(pack: DogPack, holding: boolean): Footprint {
  const halfWidth = pack.radius * HALF_WIDTH_SHARE;
  const nose = gripReach(pack) + (holding ? CARRY_M : MUZZLE_M);
  return { front: Math.max(0, nose - halfWidth), rear: Math.max(0, pack.radius - halfWidth), halfWidth };
}

/**
 * Only a dog's paws and body, its head left out: the capsule reaches no further ahead of its centre
 * than its rump reaches behind (the forelegs stand under the chest about as far forward as the hind
 * legs stand back). A dog in a game with a toy walks round the other toys lying out with this
 * (navigation Neighbour.paws): its head, up off the floor, passes over them as it turns or reaches past.
 */
export const pawsOf = (fp: Footprint): Footprint => ({ ...fp, front: Math.min(fp.front, fp.rear) });

/** The footprint's core segment for a dog at `pos` facing `heading`: [rear end, front end]. */
export function spine(pos: Vec2, heading: number, fp: Footprint): readonly [Vec2, Vec2] {
  const fx = Math.sin(heading), fz = Math.cos(heading);
  return [
    { x: pos.x - fx * fp.rear, z: pos.z - fz * fp.rear },
    { x: pos.x + fx * fp.front, z: pos.z + fz * fp.front },
  ];
}

/** The tip of the footprint: the nose, or the far side of a carried toy. */
export function noseTip(pos: Vec2, heading: number, fp: Footprint): Vec2 {
  const reach = fp.front + fp.halfWidth;
  return { x: pos.x + Math.sin(heading) * reach, z: pos.z + Math.cos(heading) * reach };
}

export interface ClosestPair {
  /** The point on the first segment nearest the second. */
  readonly a: Vec2;
  /** The point on the second segment nearest the first. */
  readonly b: Vec2;
  readonly distance: number;
}

const DEGENERATE = 1e-12;

/** The closest points of segments p1-q1 and p2-q2 (Ericson, Real-Time Collision Detection, 5.1.9). */
export function closestPair(p1: Vec2, q1: Vec2, p2: Vec2, q2: Vec2): ClosestPair {
  const d1x = q1.x - p1.x, d1z = q1.z - p1.z, d2x = q2.x - p2.x, d2z = q2.z - p2.z;
  const rx = p1.x - p2.x, rz = p1.z - p2.z;
  const a = d1x * d1x + d1z * d1z, e = d2x * d2x + d2z * d2z, f = d2x * rx + d2z * rz;
  let s = 0, t = 0;
  if (a > DEGENERATE || e > DEGENERATE) {
    if (a <= DEGENERATE) {
      t = clamp(f / e, 0, 1);
    } else {
      const c = d1x * rx + d1z * rz;
      if (e <= DEGENERATE) {
        s = clamp(-c / a, 0, 1);
      } else {
        const b = d1x * d2x + d1z * d2z, denom = a * e - b * b;
        // Parallel segments: any s works as a start; the clamps below find the true pair.
        s = denom > DEGENERATE ? clamp((b * f - c * e) / denom, 0, 1) : 0;
        t = (b * s + f) / e;
        if (t < 0) { t = 0; s = clamp(-c / a, 0, 1); }
        else if (t > 1) { t = 1; s = clamp((b - c) / a, 0, 1); }
      }
    }
  }
  const pa = { x: p1.x + d1x * s, z: p1.z + d1z * s }, pb = { x: p2.x + d2x * t, z: p2.z + d2z * t };
  return { a: pa, b: pb, distance: Math.hypot(pa.x - pb.x, pa.z - pb.z) };
}

/** A body on the floor: where it stands, which way it faces, and its footprint. */
export interface Placed {
  readonly pos: Vec2;
  readonly heading: number;
  readonly footprint: Footprint;
}

export interface Contact {
  /** Free floor between the two footprints (m); negative when they overlap. */
  readonly clearance: number;
  /** Unit direction from the other body's nearest point toward this one's (x, z). */
  readonly nx: number;
  readonly nz: number;
}

/** How two footprints meet: the clearance between them and the way apart. */
export function contact(self: Placed, other: Placed): Contact {
  const [p1, q1] = spine(self.pos, self.heading, self.footprint);
  const [p2, q2] = spine(other.pos, other.heading, other.footprint);
  const pair = closestPair(p1, q1, p2, q2);
  const clearance = pair.distance - self.footprint.halfWidth - other.footprint.halfWidth;
  if (pair.distance > 1e-6) return { clearance, nx: (pair.a.x - pair.b.x) / pair.distance, nz: (pair.a.z - pair.b.z) / pair.distance };
  // Crossing spines: apart from the other's centre, else straight back along this one's heading.
  const cx = self.pos.x - other.pos.x, cz = self.pos.z - other.pos.z, c = Math.hypot(cx, cz);
  if (c > 1e-6) return { clearance, nx: cx / c, nz: cz / c };
  return { clearance, nx: -Math.sin(self.heading), nz: -Math.cos(self.heading) };
}

/** Free floor between two footprints (m); negative when they overlap. */
export function clearance(self: Placed, other: Placed): number {
  const [p1, q1] = spine(self.pos, self.heading, self.footprint);
  const [p2, q2] = spine(other.pos, other.heading, other.footprint);
  return closestPair(p1, q1, p2, q2).distance - self.footprint.halfWidth - other.footprint.halfWidth;
}
