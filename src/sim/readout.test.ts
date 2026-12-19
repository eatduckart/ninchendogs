import { describe, expect, it } from 'vitest';
import { WANT_IDS } from '../game/ids';
import { mindReadout } from './readout';
import { freshMind } from './state';
import type { DogState } from './types';

const dog: DogState = {
  id: 'dog-a', pos: { x: 0, z: 0 }, heading: 0, speed: 0, action: 'idle', actionStartedAt: 0, posturePhase: null,
  posture: 'stand', mood: 'content', wants: Object.fromEntries(WANT_IDS.map((w) => [w, 0])) as DogState['wants'],
  attentive: 0, lookAt: null, holding: null, petting: null, rng: 1,
};

describe('mindReadout', () => {
  it('reads the routine, its stage, a mood hold and the posture machine', () => {
    const mind = {
      ...freshMind({ kind: 'toy', toy: 'ball', stage: 'chase', toPlayer: true, detour: null, points: [], leg: 0, teased: false, stageUntil: 3, until: 9 }),
      moodHold: { mood: 'proud' as const, until: 5 },
    };
    const read = mindReadout({ ...dog, mind });
    expect(read.routine).toEqual({ kind: 'toy', stage: 'chase', until: 9 });
    expect(read.moodHold).toEqual({ mood: 'proud', until: 5 });
    expect(read.body).toEqual({ gesture: null, queue: [], until: 0, contactAt: 0 });
    // A copy: the mind itself is never handed out.
    expect(read.moodHold).not.toBe(mind.moodHold);
  });

  it('reads nothing from a dog with no mind', () => {
    expect(mindReadout(dog)).toEqual({ routine: null, moodHold: null, glance: null, body: null });
  });
});
