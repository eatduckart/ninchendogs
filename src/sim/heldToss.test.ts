import { describe, expect, it } from 'vitest';
import { angleDelta } from './math';
import type { SimDog } from './state';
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
  it.each(['today', 'closer'] as const)('sets one toy down after play without reversing the turn (%s)', (mode) => {
    const home = fakeContext([fakePack('a', 'picky')], { features: { 'move.sideBySide': mode } });
    let w = stepWorld(createWorld(home, { seed: 2, roster: ['a'] }), [toss()], home);
    for (let i = 0; i < 25 * 60 && !w.dogs.a.holding; i++) w = stepWorld(w, [], home);
    expect(w.toys.ball?.heldBy).toBe('a');
    const picked = w.tick;
    let turn = 0, reversals = 0, playing = 0;
    while (w.toys.ball?.heldBy && w.tick - picked < 30 * 60) {
      const d = w.dogs.a as SimDog;
      const next = stepWorld(w, w.tick === picked ? [toss({ x: -0.5, z: -0.4 })] : [], home);
      const routine = d.mind.routine;
      if (routine.kind === 'toy' && routine.stage === 'play' && routine.stageUntil > 0 && next.t >= routine.stageUntil) {
        playing++;
        const delta = angleDelta(d.heading, next.dogs.a.heading);
        if (Math.abs(delta) > 1e-8) {
          if (turn && Math.sign(delta) !== turn) reversals++;
          turn = Math.sign(delta);
        }
      }
      w = next;
    }
    expect(playing).toBeGreaterThan(0);
    expect(reversals).toBe(0);
    expect(w.toys.ball?.heldBy).toBeNull();
    expect(w.events.some((e) => e.kind === 'drop' && e.toy === 'ball')).toBe(true);
    console.info('After solo play (%s), set down after %s s', mode, ((w.tick - picked) / 60).toFixed(2));
  });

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
