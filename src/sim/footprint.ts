/**
 * A dog's footprint on the floor plane: an oriented capsule (a segment along its heading, widened
 * by half its body's width). Dogs are long: the muzzle sits about the grip reach ahead of the
 * centre and the rump about the navigation radius behind it, so a circle round the centre lets one
 * dog's head into another's body when it comes up from behind. Every size here comes from pack
 * data (the radius, the grip reach, DogPack.body and DogPack.head). Pure geometry; no state.
 */
import type { ActionId, DogPack, HeadReach } from '../dogs/types';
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

export interface Footprint {
  /** Where the capsule's core segment ends ahead of the centre, along the heading (m). */
  readonly front: number;
  /** Where it ends behind the centre (m). */
  readonly rear: number;
  /** The capsule's radius round that segment: half the body's width (m). */
  readonly halfWidth: number;
  /**
   * The same body as other dogs keep clear of it, its head as drawn included (headSpace); absent, this
   * one. Only ever kept from another dog: the head passes over toys lying out and props.
   */
  readonly headed?: Footprint;
  /**
   * The head as drawn, ears included, as a second capsule along the heading: its core from `back` to
   * `front` ahead of the centre, `halfWidth` round. Only in a dog's head space (headSpace).
   */
  readonly head?: { readonly back: number; readonly front: number; readonly halfWidth: number };
}

/** Shown with these, the head is down and forward (its HeadReach lowReachM): the nose to the floor, a play bow. */
export const HEAD_DOWN: ReadonlySet<ActionId> = new Set<ActionId>(['sniff', 'pickup', 'drop', 'eat', 'drink', 'chew', 'play_bounce']);

/**
 * The pack's head as drawn (DogPack.head), or for a pack without one: reaching 6 cm past its nose with
 * the head up and 5 cm more with it down, and three quarters of its radius to either side.
 */
export function headReach(pack: DogPack): HeadReach {
  if (pack.head) return pack.head;
  const reachM = gripReach(pack) + MUZZLE_M + 0.06;
  return { reachM, lowReachM: reachM + 0.05, halfWidthM: pack.radius * 0.75 };
}

/**
 * The dog as other dogs keep clear of it: its footprint, and its head as drawn (DogPack.head) as a second
 * capsule from its middle out to as far as its head reaches (lowered, `low`, or up), as wide as the head
 * with its ears. Two dogs keep FOOTPRINT_GAP_M between these, so their heads as drawn never meet, nor a
 * head and a body (heads.test.ts; engine.test.ts holds every drawn head within FOOTPRINT_GAP_M / 2 of this).
 */
export function headSpace(pack: DogPack, holding: boolean, low: boolean): Footprint {
  const kept = spaces(pack), at = (holding ? 2 : 0) + (low ? 1 : 0);
  const known = kept[at];
  if (known) return known;
  const body = footprint(pack, holding), head = headReach(pack);
  const front = Math.max(0, (low ? head.lowReachM : head.reachM) - head.halfWidthM);
  const rear = WHOLE.has(pack) ? Math.max(body.rear, pack.body.rearM - body.halfWidth) : body.rear;
  return (kept[at] = { ...body, rear, head: { back: 0, front, halfWidth: head.halfWidthM } });
}

/** The packs of wholeBody. */
const WHOLE = new WeakSet<DogPack>();
const WHOLE_OF = new WeakMap<DogPack, DogPack>();
/**
 * The pack as it is read while a close visit is on (G20): the same dog in every way, but the room kept
 * between two dogs reaches to the end of the body as drawn, tail and all (DogPack.body rearM). Seen from near,
 * a hind leg or a tail brushing the other dog shows; across the room it does not.
 */
export function wholeBody(pack: DogPack): DogPack {
  const known = WHOLE_OF.get(pack);
  if (known) return known;
  const whole = { ...pack };
  WHOLE.add(whole);
  WHOLE_OF.set(pack, whole);
  return whole;
}

/** G22. Give the flanks and tail their measured room, keeping the head as it is. */
export function passingSpace(pack: DogPack, holding: boolean, low: boolean): Footprint {
  const space = headSpace(pack, holding, low);
  const { halfWidthM: halfWidth, rearM } = pack.body;
  // A wide coat can reach to either side on a sideways look, all the way along the head segment.
  const front = Math.max(space.front + space.halfWidth - halfWidth, space.head?.front ?? 0);
  return { front, rear: rearM - halfWidth, halfWidth, head: space.head };
}

/** Each pack's head spaces and steering footprints (holding or not, head up or down), worked out once: they are asked for every step. */
const SPACES = new WeakMap<DogPack, (Footprint | undefined)[]>();
const spaces = (pack: DogPack): (Footprint | undefined)[] => {
  let kept = SPACES.get(pack);
  if (!kept) SPACES.set(pack, (kept = []));
  return kept;
};

/** Free floor between a point and a placed body, head included (negative inside it). */
export function pointClearance(p: Vec2, b: Placed): number {
  const [s, e] = spine(b.pos, b.heading, b.footprint);
  const body = segmentDistance(p, s, e) - b.footprint.halfWidth;
  const h = b.footprint.head;
  if (!h) return body;
  const [hs, he] = headSegment(b, h);
  return Math.min(body, segmentDistance(p, hs, he) - h.halfWidth);
}

/** How far a point is from a segment. */
function segmentDistance(p: Vec2, a: Vec2, b: Vec2): number {
  const abx = b.x - a.x, abz = b.z - a.z, len2 = abx * abx + abz * abz;
  const t = len2 > 1e-12 ? clamp(((p.x - a.x) * abx + (p.z - a.z) * abz) / len2, 0, 1) : 0;
  return Math.hypot(p.x - a.x - abx * t, p.z - a.z - abz * t);
}

/** The footprint with its head (headSpace) for keeping clear of other dogs: what a dog steers by. */
export function withHead(pack: DogPack, holding: boolean, low = false): Footprint {
  const kept = spaces(pack), at = 4 + (holding ? 2 : 0) + (low ? 1 : 0);
  return kept[at] ?? (kept[at] = { ...footprint(pack, holding), headed: headSpace(pack, holding, low) });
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

/** How two footprints meet (heads included, when they have them): the clearance between them and the way apart. */
export function contact(self: Placed, other: Placed): Contact {
  const [p1, q1] = spine(self.pos, self.heading, self.footprint);
  const [p2, q2] = spine(other.pos, other.heading, other.footprint);
  let pair = closestPair(p1, q1, p2, q2), clearance = pair.distance - self.footprint.halfWidth - other.footprint.halfWidth;
  const h1 = self.footprint.head, h2 = other.footprint.head;
  if (h1 || h2) {
    const s1 = h1 ? headSegment(self, h1) : null, s2 = h2 ? headSegment(other, h2) : null;
    const tryPair = (a1: Vec2, b1: Vec2, r1: number, a2: Vec2, b2: Vec2, r2: number): void => {
      const at = closestPair(a1, b1, a2, b2), c = at.distance - r1 - r2;
      if (c < clearance) { clearance = c; pair = at; }
    };
    if (s1 && h1) tryPair(s1[0], s1[1], h1.halfWidth, p2, q2, other.footprint.halfWidth);
    if (s2 && h2) tryPair(p1, q1, self.footprint.halfWidth, s2[0], s2[1], h2.halfWidth);
    if (s1 && h1 && s2 && h2) tryPair(s1[0], s1[1], h1.halfWidth, s2[0], s2[1], h2.halfWidth);
  }
  if (pair.distance > 1e-6) return { clearance, nx: (pair.a.x - pair.b.x) / pair.distance, nz: (pair.a.z - pair.b.z) / pair.distance };
  // Crossing spines: apart from the other's centre, else straight back along this one's heading.
  const cx = self.pos.x - other.pos.x, cz = self.pos.z - other.pos.z, c = Math.hypot(cx, cz);
  if (c > 1e-6) return { clearance, nx: cx / c, nz: cz / c };
  return { clearance, nx: -Math.sin(self.heading), nz: -Math.cos(self.heading) };
}

/** Free floor between two footprints (m), heads included when they have them; negative when they overlap. */
export function clearance(self: Placed, other: Placed): number {
  const [p1, q1] = spine(self.pos, self.heading, self.footprint);
  const [p2, q2] = spine(other.pos, other.heading, other.footprint);
  const body = closestPair(p1, q1, p2, q2).distance - self.footprint.halfWidth - other.footprint.halfWidth;
  const h1 = self.footprint.head, h2 = other.footprint.head;
  if (!h1 && !h2) return body;
  let least = body;
  const s1 = h1 ? headSegment(self, h1) : null, s2 = h2 ? headSegment(other, h2) : null;
  if (s1 && h1) least = Math.min(least, closestPair(s1[0], s1[1], p2, q2).distance - h1.halfWidth - other.footprint.halfWidth);
  if (s2 && h2) least = Math.min(least, closestPair(p1, q1, s2[0], s2[1]).distance - self.footprint.halfWidth - h2.halfWidth);
  if (s1 && h1 && s2 && h2) least = Math.min(least, closestPair(s1[0], s1[1], s2[0], s2[1]).distance - h1.halfWidth - h2.halfWidth);
  return least;
}

/** How far from its centre any part of a footprint reaches (its head included): a bound for quick checks. */
export function footprintReach(fp: Footprint): number {
  const h = fp.head;
  const along = Math.max(fp.rear, fp.front, h ? Math.max(h.front, -h.back) : 0);
  return along + Math.max(fp.halfWidth, h ? h.halfWidth : 0);
}

/**
 * Whether two placed bodies are certainly at least `gap` apart, from their centres and reaches alone
 * (footprintReach): never true when they may be closer, so a caller can skip the full clearance.
 */
export function surelyApart(a: Placed, b: Placed, gap: number): boolean {
  const dx = a.pos.x - b.pos.x, dz = a.pos.z - b.pos.z, reach = footprintReach(a.footprint) + footprintReach(b.footprint) + gap;
  return dx * dx + dz * dz > reach * reach;
}

/** The core of a placed body's head capsule (Footprint.head): [its back end, its front end]. */
function headSegment(b: Placed, h: NonNullable<Footprint['head']>): readonly [Vec2, Vec2] {
  const fx = Math.sin(b.heading), fz = Math.cos(b.heading);
  return [{ x: b.pos.x + fx * h.back, z: b.pos.z + fz * h.back }, { x: b.pos.x + fx * h.front, z: b.pos.z + fz * h.front }];
}
