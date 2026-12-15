import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { describe, expect, it } from 'vitest';
import type { DogState } from '../sim/types';
import { angleDelta, interpolateDog, lerpAngle, safeAlpha, yawForHeading } from './interpolate';

const dog = (x: number, z: number, heading: number, speed = 0): DogState => ({
  id: 'a', pos: { x, z }, heading, speed, action: 'idle', actionStartedAt: 0, posturePhase: null, posture: 'stand',
  mood: 'content', wants: { snack: 0, drink: 0, attention: 0, play: 0, rest: 0, tidy: 0 }, attentive: 0,
  lookAt: null, holding: null, petting: null, rng: 1,
});

describe('interpolation', () => {
  it('turns the short way round across the seam at PI', () => {
    expect(angleDelta(Math.PI - 0.1, -Math.PI + 0.1)).toBeCloseTo(0.2);
    expect(lerpAngle(Math.PI - 0.1, -Math.PI + 0.1, 0.5)).toBeCloseTo(Math.PI);
    expect(lerpAngle(0.2, -0.2, 0.25)).toBeCloseTo(0.1);
  });

  it('interpolates position, heading and speed between two sim states', () => {
    const pose = interpolateDog(dog(0, 0, 0, 0.2), dog(1, -2, Math.PI / 2, 0.4), 0.25);
    expect(pose.x).toBeCloseTo(0.25);
    expect(pose.z).toBeCloseTo(-0.5);
    expect(pose.heading).toBeCloseTo(Math.PI / 8);
    expect(pose.speed).toBeCloseTo(0.25);
  });

  it('draws the current state alone when the dog has just appeared or alpha is odd', () => {
    expect(interpolateDog(undefined, dog(1, 2, 3), 0)).toMatchObject({ x: 1, z: 2, heading: 3 });
    expect(safeAlpha(Number.NaN)).toBe(1);
    expect(safeAlpha(-1)).toBe(0);
    expect(safeAlpha(7)).toBe(1);
  });

  it('turns a model that faces -Z to the sim heading (forward = sin h, cos h)', () => {
    for (const heading of [0, 0.7, Math.PI / 2, Math.PI, -2.4]) {
      const forward = Vector3.TransformNormal(new Vector3(0, 0, -1), Matrix.RotationY(yawForHeading(heading)));
      expect(forward.x).toBeCloseTo(Math.sin(heading));
      expect(forward.z).toBeCloseTo(Math.cos(heading));
    }
  });
});
