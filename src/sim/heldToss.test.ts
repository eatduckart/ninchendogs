import { describe, expect, it } from 'vitest';
import { fakeContext, fakePack } from './testing';
import type { Intent, World } from './types';
import { createWorld, stepWorld } from './world';

const ctx = fakeContext([fakePack('a', 'picky')]);
const toss = (to = { x: 0.6, z: -0.6 }): Intent => ({ kind: 'toss-toy', toy: 'ball', to });

/** Plays a fetch until the dog has the ball in its mouth, or null if it never picks it up. */
function holdingBall(seed: number): World | null {
  let w = stepWorld(createWorld(ctx, { seed, roster: ['a'] }), [toss()], ctx);
  for (let i = 0; i < 25 * 60; i++) {
    if (w.dogs.a.holding === 'ball' && w.toys.ball?.heldBy === 'a') return w;
    w = stepWorld(w, [], ctx);
  }
  return null;
}

describe('a toss of a toy a dog is holding', () => {
  it('leaves the toy with that dog: no flight, no squeak, the game goes on', () => {
    let checked = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const held = holdingBall(seed);
      if (!held) continue;
      checked++;
      const next = stepWorld(held, [toss({ x: -0.5, z: -0.4 })], ctx);
      expect(next.toys.ball?.heldBy).toBe('a');
      expect(next.toys.ball?.inFlight).toBeNull();
      expect(next.dogs.a.holding).toBe('ball');
      expect(next.events.some((e) => e.kind === 'cue' && e.cue === 'squeak')).toBe(false);
      // The toy ends on the floor in its own time, as after any fetch.
      let w = next;
      for (let i = 0; i < 30 * 60 && w.toys.ball?.heldBy !== null; i++) w = stepWorld(w, [], ctx);
      expect(w.toys.ball?.heldBy).toBeNull();
    }
    expect(checked).toBeGreaterThan(0);
  });
});
