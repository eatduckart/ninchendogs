import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { describe, expect, it } from 'vitest';
import { flightPoint } from '../sim/tossArc';
import type { DogState, ToyFlight, World } from '../sim/types';
import { gazePoint, LOOK_DOWN_FAR_M, LOOK_DOWN_FAR_RAD, LOOK_DOWN_MAX_RAD, lookTargetFor, TOY_MIDDLE_M } from './gazeTarget';
import type { DogPose } from './interpolate';

const dog = (lookAt: DogState['lookAt']): DogState => ({
  id: 'a', pos: { x: 0, z: 0 }, heading: 0, speed: 0, action: 'idle', actionStartedAt: 0, posturePhase: null, posture: 'stand',
  mood: 'curious', wants: { snack: 0, drink: 0, attention: 0, play: 0, rest: 0, tidy: 0 }, attentive: 0, lookAt, holding: null, petting: null, rng: 1,
});
const pose: DogPose = { x: 0, z: 0, heading: 0, speed: 0 };
const EYE = 0.32;
const camera = new Vector3(0, 1.5, 3.9);
/** How far below level the gaze from the eyes to `target` points, in radians (positive is down). */
const downward = (target: Vector3): number => Math.atan2(EYE - target.y, Math.hypot(target.x - pose.x, target.z - pose.z));

describe('where a dog looks', () => {
  const flight: ToyFlight = { from: { x: 0, z: 2.7 }, to: { x: 0.4, z: -0.6 }, startedAt: 1, duration: 1.2, height: 0.6, arc: 0.5 };
  const toys: World['toys'] = { ball: { pos: { x: 0, z: 2.7 }, heldBy: null, inFlight: flight } };

  it('follows a toy in the air along the very arc it is drawn on, never lower than a gentle downward glance', () => {
    for (let t = 1; t <= 2.2; t += 0.05) {
      const target = lookTargetFor(dog({ toy: 'ball' }), pose, camera, toys, t, EYE);
      const p = flightPoint(flight, t);
      expect(target).not.toBeNull();
      expect(target!.x).toBeCloseTo(p.x);
      expect(target!.z).toBeCloseTo(p.z);
      expect(target!.y).toBeGreaterThanOrEqual(TOY_MIDDLE_M + p.lift - 1e-9);
      expect(downward(target!)).toBeLessThanOrEqual(LOOK_DOWN_MAX_RAD + 1e-9);
    }
  });

  it('never lowers its head more than a little to look at a toy or a spot on the floor, however near', () => {
    const resting: World['toys'] = { ball: { pos: { x: 0.2, z: 0.3 }, heldBy: null, inFlight: null } };
    for (const at of [{ x: 0.1, z: 0.2 }, { x: 0.5, z: 0.9 }, { x: -1, z: -1 }]) {
      expect(downward(lookTargetFor(dog(at), pose, camera, resting, 0, EYE)!)).toBeLessThanOrEqual(LOOK_DOWN_MAX_RAD + 1e-9);
    }
    expect(downward(lookTargetFor(dog({ toy: 'ball' }), pose, camera, resting, 0, EYE)!)).toBeLessThanOrEqual(LOOK_DOWN_MAX_RAD + 1e-9);
    // Far away the floor itself is within that glance, and is looked at where it is.
    expect(gazePoint(0, 0.2, 9, pose, EYE).y).toBe(0.2);
  });

  it('looks across the room near level: a spot or a toy lying further off never lowers its head more than a couple of degrees', () => {
    // The toss audit: a dog trotting to where a toy landed, its gaze 7 degrees down at the spot, read nose-down and heavy-lidded from above.
    for (const at of [{ x: 0, z: -LOOK_DOWN_FAR_M - 0.01 }, { x: 0.6, z: -0.9 }, { x: -1.2, z: 0.4 }]) {
      expect(downward(lookTargetFor(dog(at), pose, camera, {}, 0, EYE)!)).toBeLessThanOrEqual(LOOK_DOWN_FAR_RAD + 1e-9);
      const lying: World['toys'] = { ball: { pos: at, heldBy: null, inFlight: null } };
      expect(downward(lookTargetFor(dog({ toy: 'ball' }), pose, camera, lying, 0, EYE)!)).toBeLessThanOrEqual(LOOK_DOWN_FAR_RAD + 1e-9);
    }
    expect(LOOK_DOWN_FAR_RAD).toBeLessThanOrEqual((2 * Math.PI) / 180 + 1e-9);
  });

  it('looks at the player through the camera, and at nothing for a toy that is not there', () => {
    expect(lookTargetFor(dog('player'), pose, camera, {}, 0, EYE)).toEqual(camera);
    expect(lookTargetFor(dog({ toy: 'rope' }), pose, camera, toys, 1.5, EYE)).toBeNull();
    expect(lookTargetFor(dog(null), pose, camera, toys, 1.5, EYE)).toBeNull();
  });
});
