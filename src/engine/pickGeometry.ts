/**
 * Pure ray geometry for picking. Dogs are picked against simple shapes that follow their bones
 * (a sphere for the head, a capsule for the body) rather than skinned triangles: it is cheap,
 * exact enough for a fingertip, and can be made generous for small dogs on a phone screen.
 */
import type { PetRegion } from '../sim/types';

export interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** `direction` must be unit length. */
export interface Ray {
  readonly origin: Vec3;
  readonly direction: Vec3;
}

const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;

/**
 * Whether a dog the ray hits at `dogT` is what a touch is on, rather than the scene behind or around
 * it: when nothing else is hit, when the dog is hit first, and always over a place a dog rests on
 * (the sofa, tested as one box that wraps a dog curled on its seat).
 */
export function dogWins(dogT: number, place: { readonly t: number; readonly holdsDogs?: boolean } | null): boolean {
  return place === null || place.holdsDogs === true || dogT <= place.t;
}

export function pointAt(ray: Ray, t: number): Vec3 {
  return { x: ray.origin.x + ray.direction.x * t, y: ray.origin.y + ray.direction.y * t, z: ray.origin.z + ray.direction.z * t };
}

/** Nearest non-negative distance along the ray to the sphere, or null. */
export function raySphere(ray: Ray, center: Vec3, radius: number): number | null {
  const oc = sub(ray.origin, center);
  const b = dot(oc, ray.direction);
  const c = dot(oc, oc) - radius * radius;
  const disc = b * b - c;
  if (disc < 0) return null;
  const s = Math.sqrt(disc);
  if (-b + s < 0) return null;
  return Math.max(0, -b - s);
}

/** Nearest non-negative distance along the ray to the capsule from a to b, or null. */
export function rayCapsule(ray: Ray, a: Vec3, b: Vec3, radius: number): number | null {
  const ba = sub(b, a);
  const oa = sub(ray.origin, a);
  const baba = dot(ba, ba);
  const bard = dot(ba, ray.direction);
  const baoa = dot(ba, oa);
  const rdoa = dot(ray.direction, oa);
  const oaoa = dot(oa, oa);
  const qa = baba - bard * bard;
  let best: number | null = null;
  if (qa > 1e-12) {
    const qb = baba * rdoa - baoa * bard;
    const qc = baba * oaoa - baoa * baoa - radius * radius * baba;
    const h = qb * qb - qa * qc;
    if (h >= 0) {
      const t = (-qb - Math.sqrt(h)) / qa;
      const along = baoa + t * bard;
      if (t >= 0 && along > 0 && along < baba) best = t;
    }
  }
  for (const end of [a, b]) {
    const t = raySphere(ray, end, radius);
    if (t !== null && (best === null || t < best)) best = t;
  }
  return best;
}

/** Nearest hit on an upright closed cylinder standing on `base` (its bottom centre). */
export function rayCylinder(ray: Ray, base: Vec3, radius: number, height: number): number | null {
  const { origin: o, direction: d } = ray;
  let best: number | null = null;
  const consider = (t: number): void => {
    if (t >= 0 && (best === null || t < best)) best = t;
  };
  const ox = o.x - base.x;
  const oz = o.z - base.z;
  const qa = d.x * d.x + d.z * d.z;
  if (qa > 1e-12) {
    const qb = ox * d.x + oz * d.z;
    const qc = ox * ox + oz * oz - radius * radius;
    const h = qb * qb - qa * qc;
    if (h >= 0) {
      for (const t of [(-qb - Math.sqrt(h)) / qa, (-qb + Math.sqrt(h)) / qa]) {
        const y = o.y + d.y * t;
        if (y >= base.y && y <= base.y + height) consider(t);
      }
    }
  }
  if (Math.abs(d.y) > 1e-12) {
    for (const capY of [base.y, base.y + height]) {
      const t = (capY - o.y) / d.y;
      const x = ox + d.x * t;
      const z = oz + d.z * t;
      if (x * x + z * z <= radius * radius) consider(t);
    }
  }
  return best;
}

/** Nearest non-negative distance along the ray into an axis-aligned box, or null. */
export function rayBox(ray: Ray, min: Vec3, max: Vec3): number | null {
  let near = 0;
  let far = Infinity;
  for (const axis of ['x', 'y', 'z'] as const) {
    const o = ray.origin[axis];
    const d = ray.direction[axis];
    if (Math.abs(d) < 1e-12) {
      if (o < min[axis] || o > max[axis]) return null;
      continue;
    }
    let t0 = (min[axis] - o) / d;
    let t1 = (max[axis] - o) / d;
    if (t0 > t1) [t0, t1] = [t1, t0];
    near = Math.max(near, t0);
    far = Math.min(far, t1);
    if (near > far) return null;
  }
  return near;
}

/** Distance along the ray to the horizontal plane at height y, or null if it never gets there. */
export function rayPlaneY(ray: Ray, y: number): number | null {
  if (Math.abs(ray.direction.y) < 1e-12) return null;
  const t = (y - ray.origin.y) / ray.direction.y;
  return t >= 0 ? t : null;
}

export function closestOnSegment(p: Vec3, a: Vec3, b: Vec3): Vec3 {
  const ab = sub(b, a);
  const length = dot(ab, ab);
  const t = length > 0 ? Math.min(1, Math.max(0, dot(sub(p, a), ab) / length)) : 0;
  return { x: a.x + ab.x * t, y: a.y + ab.y * t, z: a.z + ab.z * t };
}

/** Below this share of the head radius (under its centre) a touch counts as the chin. */
export const CHIN_BAND = 0.25;
/** Below this share of the body radius (under its axis) a touch counts as the belly. */
export const BELLY_BAND = 0.35;

export interface PartHit {
  readonly part: 'head' | 'torso' | 'paws';
  readonly point: Vec3;
  /** The head sphere's centre, the closest point on the body axis to the touch, or the paw's centre. */
  readonly center: Vec3;
  /** The un-inflated radius of that part. */
  readonly radius: number;
}

/**
 * Head or chin from the touch relative to the head; back or belly relative to the body axis; the
 * back paws as they are.
 */
export function classifyPetRegion(hit: PartHit, bellyUp: boolean): PetRegion {
  if (hit.part === 'paws') return 'paws';
  const rise = (hit.point.y - hit.center.y) / Math.max(1e-6, hit.radius);
  if (hit.part === 'head') return rise < -CHIN_BAND ? 'chin' : 'head';
  if (bellyUp) return 'belly';
  return rise < -BELLY_BAND ? 'belly' : 'back';
}

/** A dog's pick shapes this frame, all following its bones. */
export interface DogShapes {
  readonly head: { readonly center: Vec3; readonly radius: number };
  /** The body capsule from a to b. */
  readonly body: { readonly a: Vec3; readonly b: Vec3; readonly radius: number };
  /** Centres of the back paws (none when the rig has no paw bones behind the body). */
  readonly paws: readonly Vec3[];
  readonly pawRadius: number;
}

/** A paw sphere is widened by this share of the fingertip slop: enough to find, not enough to swallow the body. */
export const PAW_SLOP_SHARE = 0.5;

/**
 * What a ray touches on a dog. A touch on the head, the body or a back paw itself wins, nearest
 * first (a paw widened a little, as paws are small); only a touch that misses all three falls back
 * to the fingertip slop around the head and body. Touches below the floor do not count.
 */
export function hitDogParts(ray: Ray, shapes: DogShapes, inflate: number): PartHit & { readonly t: number } | null {
  const above = (t: number | null): t is number => t !== null && pointAt(ray, t).y > -0.01;
  type Candidate = { readonly t: number; readonly part: PartHit['part']; readonly paw?: Vec3 };
  const nearest = (list: readonly (Candidate | null)[]): Candidate | null =>
    list.reduce<Candidate | null>((best, c) => (c && (!best || c.t < best.t) ? c : best), null);
  const head = (grow: number): Candidate | null => {
    const t = raySphere(ray, shapes.head.center, shapes.head.radius + grow);
    return above(t) ? { t, part: 'head' } : null;
  };
  const body = (grow: number): Candidate | null => {
    const t = rayCapsule(ray, shapes.body.a, shapes.body.b, shapes.body.radius + grow);
    return above(t) ? { t, part: 'torso' } : null;
  };
  const paws = shapes.paws.map((paw): Candidate | null => {
    const t = raySphere(ray, paw, shapes.pawRadius + inflate * PAW_SLOP_SHARE);
    return above(t) ? { t, part: 'paws', paw } : null;
  });
  const best = nearest([head(0), body(0), ...paws]) ?? nearest([head(inflate), body(inflate)]);
  if (!best) return null;
  const point = pointAt(ray, best.t);
  if (best.part === 'paws' && best.paw) return { t: best.t, part: 'paws', point, center: best.paw, radius: shapes.pawRadius };
  if (best.part === 'head') return { t: best.t, part: 'head', point, center: shapes.head.center, radius: shapes.head.radius };
  return { t: best.t, part: 'torso', point, center: closestOnSegment(point, shapes.body.a, shapes.body.b), radius: shapes.body.radius };
}
