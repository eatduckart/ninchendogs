import { describe, expect, it } from 'vitest';
import {
  classifyPetRegion,
  closestOnSegment,
  pointAt,
  rayCapsule,
  rayCylinder,
  rayPlaneY,
  raySphere,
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
