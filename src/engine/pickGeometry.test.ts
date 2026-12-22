import { describe, expect, it } from 'vitest';
import { fitNearFraming, fitFarFraming } from '../scenes/home/camera';
import { HOME } from '../scenes/home/layout';
import {
  classifyPetRegion,
  closestOnSegment,
  dogWins,
  hitDogParts,
  pointAt,
  rayBox,
  rayCapsule,
  rayCylinder,
  rayPlaneY,
  raySphere,
  type DogShapes,
  type Ray,
  type Vec3,
} from './pickGeometry';

const norm = (v: Vec3): Vec3 => {
  const l = Math.hypot(v.x, v.y, v.z);
  return { x: v.x / l, y: v.y / l, z: v.z / l };
};
const ray = (origin: Vec3, toward: Vec3): Ray => ({
  origin,
  direction: norm({ x: toward.x - origin.x, y: toward.y - origin.y, z: toward.z - origin.z }),
});
/** A camera up and in front of the room, as in the home diorama. */
const camera: Vec3 = { x: 0, y: 6, z: 8 };

describe('ray shapes', () => {
  it('hits a sphere on its near side and misses beside it', () => {
    const t = raySphere(ray({ x: 0, y: 0, z: 5 }, { x: 0, y: 0, z: 0 }), { x: 0, y: 0, z: 0 }, 1);
    expect(t).toBeCloseTo(4);
    expect(raySphere(ray({ x: 0, y: 2, z: 5 }, { x: 0, y: 2, z: 0 }), { x: 0, y: 0, z: 0 }, 1)).toBeNull();
    expect(raySphere(ray({ x: 0, y: 0, z: 5 }, { x: 0, y: 0, z: 9 }), { x: 0, y: 0, z: 0 }, 1)).toBeNull();
  });

  it('hits a capsule along its body and on its rounded ends', () => {
    const a = { x: -0.2, y: 0.25, z: 0 };
    const b = { x: 0.2, y: 0.25, z: 0 };
    const body = rayCapsule(ray(camera, { x: 0, y: 0.25, z: 0 }), a, b, 0.1);
    expect(body).not.toBeNull();
    expect(pointAt(ray(camera, { x: 0, y: 0.25, z: 0 }), body as number).y).toBeGreaterThan(0.25);
    expect(rayCapsule(ray(camera, { x: 0.27, y: 0.25, z: 0 }), a, b, 0.1)).not.toBeNull();
    expect(rayCapsule(ray(camera, { x: 0.45, y: 0.25, z: 0 }), a, b, 0.1)).toBeNull();
  });

  it('hits an upright cylinder on its side or its top', () => {
    const base = { x: 1, y: 0, z: 0.5 };
    expect(rayCylinder(ray(camera, { x: 1, y: 0.05, z: 0.5 }), base, 0.15, 0.09)).not.toBeNull();
    expect(rayCylinder(ray({ x: 1, y: 2, z: 0.5 }, { x: 1, y: 0, z: 0.5 }), base, 0.15, 0.09)).toBeCloseTo(1.91);
    expect(rayCylinder(ray(camera, { x: 0.5, y: 0, z: 0.5 }), base, 0.15, 0.09)).toBeNull();
  });

  it('finds the floor in front of the camera, never behind it', () => {
    const down = ray(camera, { x: 0.5, y: 0, z: 1 });
    const t = rayPlaneY(down, 0) as number;
    expect(pointAt(down, t)).toMatchObject({ x: expect.closeTo(0.5), y: expect.closeTo(0), z: expect.closeTo(1) });
    expect(rayPlaneY(ray(camera, { x: 0, y: 8, z: 0 }), 0)).toBeNull();
  });

  it('projects onto a segment, clamped to its ends', () => {
    const a = { x: 0, y: 0, z: 0 };
    const b = { x: 2, y: 0, z: 0 };
    expect(closestOnSegment({ x: 1, y: 3, z: 0 }, a, b)).toEqual({ x: 1, y: 0, z: 0 });
    expect(closestOnSegment({ x: -4, y: 0, z: 0 }, a, b)).toEqual(a);
  });
});

describe('pet regions', () => {
  const head = { part: 'head' as const, center: { x: 0, y: 0.35, z: -0.2 }, radius: 0.1 };
  const torso = { part: 'torso' as const, center: { x: 0, y: 0.25, z: 0 }, radius: 0.12 };

  it('reads the top and sides of the head as head, the underside as chin', () => {
    expect(classifyPetRegion({ ...head, point: { x: 0, y: 0.44, z: -0.2 } }, false)).toBe('head');
    expect(classifyPetRegion({ ...head, point: { x: 0.09, y: 0.34, z: -0.2 } }, false)).toBe('head');
    expect(classifyPetRegion({ ...head, point: { x: 0, y: 0.29, z: -0.28 } }, false)).toBe('chin');
  });

  it('reads the top of the body as back and the low side as belly', () => {
    expect(classifyPetRegion({ ...torso, point: { x: 0, y: 0.37, z: 0 } }, false)).toBe('back');
    expect(classifyPetRegion({ ...torso, point: { x: 0.11, y: 0.22, z: 0 } }, false)).toBe('back');
    expect(classifyPetRegion({ ...torso, point: { x: 0.08, y: 0.17, z: 0 } }, false)).toBe('belly');
  });

  it('reads any touch on the body of a dog lying belly-up as the belly', () => {
    expect(classifyPetRegion({ ...torso, point: { x: 0, y: 0.37, z: 0 } }, true)).toBe('belly');
    expect(classifyPetRegion({ ...head, point: { x: 0, y: 0.44, z: -0.2 } }, true)).toBe('head');
  });
});

describe('boxes', () => {
  it('hits an axis-aligned box on its near face and misses beside it', () => {
    const min = { x: -1.7, y: 0, z: -1.4 };
    const max = { x: -0.8, y: 0.67, z: 0.3 };
    const t = rayBox(ray(camera, { x: -1.2, y: 0.4, z: -0.5 }), min, max);
    expect(t).not.toBeNull();
    const hit = pointAt(ray(camera, { x: -1.2, y: 0.4, z: -0.5 }), t as number);
    expect(hit.y).toBeLessThanOrEqual(0.67 + 1e-9);
    expect(rayBox(ray(camera, { x: 0, y: 0, z: 0 }), min, max)).toBeNull();
    expect(rayBox({ origin: { x: -1, y: 0.3, z: 0 }, direction: { x: 0, y: 1, z: 0 } }, min, max)).toBe(0);
  });
});

describe('a dog\'s parts', () => {
  /** A small dog facing -Z: head forward and up, the body behind it, two back paws at the rear. */
  const shapes: DogShapes = {
    head: { center: { x: 0, y: 0.36, z: -0.18 }, radius: 0.07 },
    body: { a: { x: 0, y: 0.25, z: -0.08 }, b: { x: 0, y: 0.25, z: 0.18 }, radius: 0.1 },
    paws: [{ x: -0.055, y: 0.04, z: 0.22 }, { x: 0.055, y: 0.04, z: 0.22 }],
    pawRadius: 0.045,
  };
  const behind: Vec3 = { x: 0, y: 1.2, z: 1.6 };

  it('reads a touch on a back paw as the paws, seen from behind and above', () => {
    const hit = hitDogParts(ray(behind, shapes.paws[1]), shapes, 0.06);
    expect(hit?.part).toBe('paws');
    expect(hit && classifyPetRegion(hit, false)).toBe('paws');
  });

  it('keeps a touch on the back as the back, even with fingertip slop around the paws', () => {
    const hit = hitDogParts(ray(behind, { x: 0, y: 0.35, z: 0.05 }), shapes, 0.06);
    expect(hit?.part).toBe('torso');
    expect(hit && classifyPetRegion(hit, false)).toBe('back');
  });

  it('prefers the part a touch really lands on over the slop around a nearer one', () => {
    // Straight down onto the head: the head is hit itself, so the slop around the body does not win.
    const hit = hitDogParts({ origin: { x: 0, y: 2, z: -0.2 }, direction: { x: 0, y: -1, z: 0 } }, shapes, 0.09);
    expect(hit?.part).toBe('head');
  });

  it('still finds a dog with the fingertip slop when a touch lands just beside it', () => {
    const near = hitDogParts({ origin: { x: 0.15, y: 2, z: 0.05 }, direction: { x: 0, y: -1, z: 0 } }, shapes, 0.08);
    expect(near?.part).toBe('torso');
    expect(hitDogParts({ origin: { x: 0.4, y: 2, z: 0.05 }, direction: { x: 0, y: -1, z: 0 } }, shapes, 0.08)).toBeNull();
  });

  it('reads a dog with no paws found by its head and body alone', () => {
    const hit = hitDogParts(ray(behind, { x: 0.055, y: 0.04, z: 0.22 }), { ...shapes, paws: [] }, 0.06);
    expect(hit?.part).not.toBe('paws');
  });
});

describe('a dog curled on the sofa', () => {
  /** The sofa as the scene tests it: one box over its whole footprint, up to its back. */
  const sofaMin = { x: HOME.sofa.centre.x - HOME.sofa.depth / 2, y: 0, z: HOME.sofa.centre.z - HOME.sofa.length / 2 };
  const sofaMax = { x: HOME.sofa.centre.x + HOME.sofa.depth / 2, y: HOME.sofa.height, z: HOME.sofa.centre.z + HOME.sofa.length / 2 };
  const seat = HOME.spots.sofa;
  const seatY = HOME.perches?.find((p) => p.spot === 'sofa')?.height ?? 0.35;
  /** A curled dog: a body capsule just above the seat, along it. */
  const body = { a: { x: seat.x, y: seatY + 0.14, z: seat.z - 0.16 }, b: { x: seat.x, y: seatY + 0.14, z: seat.z + 0.16 }, r: 0.13 };

  it('is what a touch on it reaches, from the near and the far end of the follow camera, on a phone and the unfolded Fold', () => {
    for (const aspect of [390 / 844, 884 / 1104]) {
      for (const fit of [fitNearFraming(aspect, HOME), fitFarFraming(aspect, HOME)]) {
        const toBack = ray(fit.position, { x: seat.x, y: seatY + 0.27, z: seat.z });
        const dogT = rayCapsule(toBack, body.a, body.b, body.r);
        const sofaT = rayBox(toBack, sofaMin, sofaMax);
        expect(dogT).not.toBeNull();
        expect(sofaT).not.toBeNull();
        // The box is entered before the dog, so the sofa would win on distance alone.
        expect(sofaT!).toBeLessThan(dogT!);
        expect(dogWins(dogT!, { t: sofaT!, holdsDogs: true })).toBe(true);
      }
    }
  });

  it('a nearer bowl or the floor in front still wins over a dog behind it; nothing else hit, the dog wins', () => {
    expect(dogWins(2, { t: 1.5, holdsDogs: false })).toBe(false);
    expect(dogWins(1.2, { t: 1.5, holdsDogs: false })).toBe(true);
    expect(dogWins(2, { t: 1.5 })).toBe(false);
    expect(dogWins(2, null)).toBe(true);
  });
});
