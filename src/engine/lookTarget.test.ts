/**
 * Where a dog looks (gameView lookTargetFor): on its way somewhere, it looks at the player only while
 * they are near where it is heading. The frame audits found a dog turning from the viewer to fetch a
 * toy with its head still turned back to the camera over its shoulder, which reads as looking back
 * before leaving (the portrayal checklist, 8.4).
 */
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { describe, expect, it } from 'vitest';
import { fakeContext, fakePack } from '../sim/testing';
import type { DogState } from '../sim/types';
import { createWorld } from '../sim/world';
import { lookTargetFor } from './gameView';

const camera = new Vector3(0, 3, 6);
const EYE = 0.34;

function dog(patch: Partial<DogState>): DogState {
  const ctx = fakeContext([fakePack('a')]);
  const w = createWorld(ctx, { seed: 1, roster: ['a'] });
  return { ...(w.dogs.a as DogState), pos: { x: 0, z: 0 }, heading: 0, speed: 0, lookAt: 'player', action: 'idle', posture: 'stand', posturePhase: null, ...patch };
}
const poseOf = (d: DogState) => ({ x: d.pos.x, z: d.pos.z, heading: d.heading, speed: d.speed });
const target = (d: DogState): Vector3 | null => lookTargetFor(d, poseOf(d), camera, {}, 0, EYE);
const isCamera = (v: Vector3 | null): boolean => v !== null && Vector3.DistanceSquared(v, camera) < 1e-9;

describe('a dog looking at the player', () => {
  it('standing or sitting, looks at the player whichever way it faces', () => {
    expect(isCamera(target(dog({ heading: 0 })))).toBe(true);
    expect(isCamera(target(dog({ heading: Math.PI })))).toBe(true);
    expect(isCamera(target(dog({ heading: Math.PI, action: 'sit', posture: 'sit', posturePhase: 'hold' })))).toBe(true);
  });

  it('on its way toward the player, or across in front of them, still looks at them', () => {
    expect(isCamera(target(dog({ heading: 0, speed: 0.4, action: 'walk' })))).toBe(true);
    expect(isCamera(target(dog({ heading: Math.PI / 4, speed: 0.4, action: 'walk' })))).toBe(true);
  });

  it('on its way with the player behind its shoulder, looks where it is going instead, at eye height', () => {
    for (const heading of [Math.PI, Math.PI / 2, -Math.PI / 2, 0.75 * Math.PI]) {
      const walking = dog({ heading, speed: 0.4, action: 'walk' });
      const aim = target(walking);
      expect(isCamera(aim), `heading ${heading.toFixed(2)}`).toBe(false);
      expect(aim?.y).toBeCloseTo(EYE);
      expect(Math.atan2(aim!.x, aim!.z)).toBeCloseTo(Math.atan2(Math.sin(heading), Math.cos(heading)));
    }
  });

  it('turning on the spot to set off, with the player behind its shoulder, looks where it is going', () => {
    const turning = dog({ heading: Math.PI / 2, speed: 0, action: 'walk' });
    expect(isCamera(target(turning))).toBe(false);
  });

  it('rising from a sit with the player behind it, looks where it is going', () => {
    const rising = dog({ heading: Math.PI, action: 'sit', posture: 'sit', posturePhase: 'exit' });
    expect(isCamera(target(rising))).toBe(false);
  });
});
