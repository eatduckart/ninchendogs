import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { describe, expect, it } from 'vitest';
import { HOME, perchHeightAt } from '../scenes/home/layout';
import { homeFor } from '../scenes/home/roomSize';
import { flightPoint, flightSeconds } from '../sim/tossArc';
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

  const span = Math.hypot(flight.to.x - flight.from.x, flight.to.z - flight.from.z);
  it.each([flight.duration, flightSeconds(span), flightSeconds(span, flight.arc)])('follows the drawn arc throughout a %s s flight', (duration) => {
    const timed = { ...flight, duration };
    const inAir = { ball: { pos: timed.from, heldBy: null, inFlight: timed } };
    for (let i = 0; i <= 24; i++) {
      const t = timed.startedAt + duration * i / 24;
      const target = lookTargetFor(dog({ toy: 'ball' }), pose, camera, inAir, t, EYE);
      const p = flightPoint(timed, t);
      expect(target).not.toBeNull();
      expect(target!.x).toBeCloseTo(p.x);
      expect(target!.z).toBeCloseTo(p.z);
      expect(target!.y).toBeCloseTo(Math.max(TOY_MIDDLE_M + p.lift, Math.min(0.2, EYE)));
    }
  });

  it('uses the selected plan when a toy rests where a perch used to be', () => {
    const layout = { ...HOME, perches: [] };
    const toys: World['toys'] = { ball: { pos: HOME.spots.sofa, heldBy: null, inFlight: null } };
    const at = lookTargetFor(dog({ toy: 'ball' }), pose, camera, toys, 0, EYE, null, layout)!;
    expect(at.y).toBeCloseTo(0.2);
    expect(at.y).toBeLessThan(lookTargetFor(dog({ toy: 'ball' }), pose, camera, toys, 0, EYE)!.y);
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

  for (const phase of ['at rest', 'landing'] as const) {
    it(`looks at a raised toy ${phase} using eye height above its surface`, () => {
      const pos = HOME.spots.sofa;
      const surface = perchHeightAt(HOME, pos);
      expect(surface).toBeGreaterThan(0);
      const eye = surface + 0.1;
      const inFlight = phase === 'landing' ? { ...flight, to: pos } : null;
      const raised: World['toys'] = { ball: { pos: inFlight?.from ?? pos, heldBy: null, inFlight } };
      const target = lookTargetFor(dog({ toy: 'ball' }), pose, camera, raised, flight.startedAt + flight.duration, surface + EYE, eye);
      expect(target?.y).toBeCloseTo(eye);
    });
  }

  for (const size of ['today', 'wider'] as const) {
    it.each(['today', 'steady'] as const)(`follows a toy over the seat and the same bare spot in the ${size} room with %s timing`, (timing) => {
      const room = homeFor({ 'home.room': size });
      const pos = room.spots.sofa;
      const seat = perchHeightAt(room, pos);
      expect(seat).toBeGreaterThan(0);
      const span = Math.hypot(pos.x - flight.from.x, pos.z - flight.from.z);
      const duration = flightSeconds(span, timing === 'steady' ? flight.arc : undefined);
      const toss = { ...flight, to: pos, duration };
      const middle = toss.startedAt + duration / 2;
      const inAir = { ball: { pos: toss.from, heldBy: null, inFlight: toss } };
      const resting = { ball: { pos, heldBy: null, inFlight: null } };
      const bare = { ...room, perches: room.perches?.filter((p) => p.spot !== 'sofa') };
      for (const [layout, surface] of [[room, seat], [bare, 0]] as const) {
        const aim = (toys: World['toys'], t: number) =>
          lookTargetFor(dog({ toy: 'ball' }), pose, camera, toys, t, seat + EYE, seat + 0.1, layout);
        const restHeight = surface === 0 ? 0.2 : seat + 0.1;
        expect(aim(resting, 0)?.y).toBeCloseTo(restHeight);
        expect(aim(inAir, toss.startedAt + duration)?.y).toBeCloseTo(restHeight);
        expect(aim(inAir, middle)?.y).toBeCloseTo(surface + TOY_MIDDLE_M + flightPoint(toss, middle).lift);
      }
    });
  }

  it('preserves arc lift over a raised surface and aims at a raised toy from the floor', () => {
    const pos = HOME.spots.sofa;
    const surface = perchHeightAt(HOME, pos);
    const arcFlight: ToyFlight = { ...flight, to: pos };
    const mid = arcFlight.startedAt + arcFlight.duration / 2;
    const p = flightPoint(arcFlight, mid);
    const inAir: World['toys'] = { ball: { pos: arcFlight.from, heldBy: null, inFlight: arcFlight } };
    expect(lookTargetFor(dog({ toy: 'ball' }), pose, camera, inAir, mid, surface + EYE, surface + 0.1)?.y).toBeCloseTo(surface + TOY_MIDDLE_M + p.lift);
    // A dog on the floor looks up to the middle of a toy resting on the raised seat.
    const resting: World['toys'] = { ball: { pos, heldBy: null, inFlight: null } };
    expect(lookTargetFor(dog({ toy: 'ball' }), pose, camera, resting, 0, EYE, 0.18)?.y).toBeCloseTo(surface + TOY_MIDDLE_M);
  });

  it('looks at the player through the camera, and at nothing for a toy that is not there', () => {
    expect(lookTargetFor(dog('player'), pose, camera, {}, 0, EYE)).toEqual(camera);
    expect(lookTargetFor(dog({ toy: 'rope' }), pose, camera, toys, 1.5, EYE)).toBeNull();
    expect(lookTargetFor(dog(null), pose, camera, toys, 1.5, EYE)).toBeNull();
  });
});
