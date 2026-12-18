import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { describe, expect, it } from 'vitest';
import { flightPoint } from '../sim/tossArc';
import type { DogState, ToyFlight, World } from '../sim/types';
import { lookTargetFor, TOY_MIDDLE_M } from './gazeTarget';
import type { DogPose } from './interpolate';

/**
 * Where a dog's gaze is aimed (the face itself is kept up where it can be seen by the dog actor,
 * faceLevel.ts; the face tests in src/dogs measure it as drawn).
 */
const dog = (lookAt: DogState['lookAt']): DogState => ({
  id: 'a', pos: { x: 0, z: 0 }, heading: 0, speed: 0, action: 'idle', actionStartedAt: 0, posturePhase: null, posture: 'stand',
  mood: 'curious', wants: { snack: 0, drink: 0, attention: 0, play: 0, rest: 0, tidy: 0 }, attentive: 0, lookAt, holding: null, petting: null, rng: 1,
});
const pose: DogPose = { x: 0, z: 0, heading: 0, speed: 0 };
const EYE = 0.32;
const camera = new Vector3(0, 1.5, 3.9);

describe('where a dog looks', () => {
  const flight: ToyFlight = { from: { x: 0, z: 2.7 }, to: { x: 0.4, z: -0.6 }, startedAt: 1, duration: 1.2, height: 0.6, arc: 0.5 };
  const toys: World['toys'] = { ball: { pos: { x: 0, z: 2.7 }, heldBy: null, inFlight: flight } };

  it('follows a toy in the air along the very arc it is drawn on', () => {
    for (let t = 1; t <= 2.2; t += 0.05) {
      const target = lookTargetFor(dog({ toy: 'ball' }), pose, camera, toys, t, EYE);
      const p = flightPoint(flight, t);
      expect(target).not.toBeNull();
      expect(target!.x).toBeCloseTo(p.x);
      expect(target!.z).toBeCloseTo(p.z);
      expect(target!.y).toBeCloseTo(Math.max(TOY_MIDDLE_M + p.lift, Math.min(0.2, EYE)));
    }
  });

  it('looks at a toy lying on the floor as at a spot on the floor a little above it, never above its own eyes', () => {
    const resting: World['toys'] = { ball: { pos: { x: 0.2, z: 0.3 }, heldBy: null, inFlight: null } };
    const atToy = lookTargetFor(dog({ toy: 'ball' }), pose, camera, resting, 0, EYE)!;
    expect([atToy.x, atToy.y, atToy.z]).toEqual([0.2, Math.min(0.2, EYE), 0.3]);
    // Lying low, its eyes a hand off the floor: level with its eyes, never up over the toy.
    expect(lookTargetFor(dog({ toy: 'ball' }), pose, camera, resting, 0, 0.1)!.y).toBeCloseTo(0.1);
    // Never below the toy's own middle.
    expect(lookTargetFor(dog({ toy: 'ball' }), pose, camera, resting, 0, 0.01)!.y).toBeCloseTo(TOY_MIDDLE_M);
    const atSpot = lookTargetFor(dog({ x: -1, z: -1 }), pose, camera, {}, 0, EYE)!;
    expect([atSpot.x, atSpot.y, atSpot.z]).toEqual([-1, 0.2, -1]);
  });

  it('looks at the player through the camera, and at nothing for a toy that is not there', () => {
    expect(lookTargetFor(dog('player'), pose, camera, {}, 0, EYE)).toEqual(camera);
    expect(lookTargetFor(dog({ toy: 'rope' }), pose, camera, toys, 1.5, EYE)).toBeNull();
    expect(lookTargetFor(dog(null), pose, camera, toys, 1.5, EYE)).toBeNull();
  });
});
