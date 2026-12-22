import { describe, expect, it } from 'vitest';
import { DOG_PACKS } from '../dogs/registry';
import type { SimDog } from './state';
import { fakeContext, runFor } from './testing';
import type { Intent, World } from './types';
import { createWorld, stepWorld } from './world';

const ctx = { ...fakeContext(DOG_PACKS), newMoods: false };
const roster = DOG_PACKS.map((p) => p.id);
const SEEDS = Array.from({ length: 80 }, (_, i) => i + 1);

/** As the game opens (shell/game.ts startWorld): every dog is called over in the first step. */
const openingCall = ({ tick, order }: World): readonly Intent[] =>
  tick === 0 ? order.map((dog) => ({ kind: 'call', dog })) : [];

const routineOf = (w: World, id: string) => (w.dogs[id] as SimDog).mind.routine;

describe('the opening hello', () => {
  it('every dog comes over and greets the player within 15 seconds', () => {
    const stillToGreet: string[] = [];
    for (const seed of SEEDS) {
      const { events } = runFor(createWorld(ctx, { seed, roster }), ctx, 15, openingCall);
      roster.forEach((id, i) => {
        const hellos = events.filter((e) => e.kind === 'greet' && e.dog === id).length;
        if (hellos !== 1) stillToGreet.push(`seed ${seed}, dog ${i + 1} of ${roster.length}: ${hellos} hellos`);
      });
    }
    expect(stillToGreet).toEqual([]);
  });

  it('a dog called later, during play, can still take an interest in the other dog, as before', () => {
    let called = 0;
    let drawn = 0;
    for (const seed of SEEDS) {
      const { world } = runFor(createWorld(ctx, { seed, roster }), ctx, 20, openingCall);
      const next = stepWorld(world, roster.map((dog) => ({ kind: 'call', dog })), ctx);
      for (const id of roster) {
        // A dog already with the player stays there; the others set off, or go along with the other's call.
        if (routineOf(world, id).kind === 'player') continue;
        const r = routineOf(next, id);
        called++;
        if (r.kind === 'player' && !r.called) drawn++;
      }
    }
    expect(called).toBeGreaterThan(0);
    expect(drawn).toBeGreaterThan(0);
  });
});
