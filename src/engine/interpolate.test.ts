import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { describe, expect, it } from 'vitest';
import type { DogState } from '../sim/types';
import { angleDelta, headingSteadier, interpolateDog, lerpAngle, safeAlpha, yawForHeading } from './interpolate';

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

  // A dog held up on its way can choose the other side at each step: about four degrees one way and back, drawn as a shimmer.
  describe('a heading that goes to and fro from step to step', () => {
    const STEP = 1 / 60, A = 0.4, B = 0.475;
    /** What is drawn at `perStep` draws a step (or a draw each `every` steps), for the headings of the steps in turn. */
    const drawn = (headings: readonly number[], perStep: number, every = 1): number[] => {
      const steady = headingSteadier(), out: number[] = [];
      for (let i = 1; i < headings.length; i += every) for (let k = 0; k < perStep; k++) out.push(steady((i - 1) * STEP, i * STEP, headings[i - 1]!, headings[i]!, (k + 0.3) / perStep));
      return out;
    };
    const toAndFro = Array.from({ length: 40 }, (_, i) => (i % 2 ? A : B));
    const widest = (a: readonly number[]): number => Math.max(...a) - Math.min(...a);

    it('is drawn still, midway, at 60 and 120 pictures a second', () => {
      for (const perStep of [1, 2]) {
        const seen = drawn(toAndFro, perStep).slice(perStep * 2);
        expect(widest(seen)).toBeLessThan(1e-9);
        expect(seen[0]).toBeCloseTo((A + B) / 2);
      }
    });
    it('stays still when a picture now and then takes two steps', () => {
      const steady = headingSteadier(), seen: number[] = [];
      for (let i = 1; i < 40; i += i % 7 === 0 ? 2 : 1) seen.push(steady((i - 1) * STEP, i * STEP, toAndFro[i - 1]!, toAndFro[i]!, 0.9));
      expect(widest(seen.slice(2))).toBeLessThan(1e-9);
    });
    it('leaves a turn, a stand and a single change of mind as they were', () => {
      const turn = Array.from({ length: 20 }, (_, i) => i * 0.05), still = Array.from({ length: 20 }, () => 1), small = Array.from({ length: 20 }, (_, i) => 1 + (i % 2) * 0.002);
      for (const run of [turn, still, small]) for (const perStep of [1, 2]) {
        const plain = run.slice(1).flatMap((to, i) => Array.from({ length: perStep }, (_, k) => lerpAngle(run[i]!, to, (k + 0.3) / perStep)));
        drawn(run, perStep).forEach((h, i) => expect(h).toBeCloseTo(plain[i]!, 12));
      }
    });
  });
});
