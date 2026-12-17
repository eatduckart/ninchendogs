import { describe, expect, it } from 'vitest';
import { createWorld } from '../sim/world';
import { fakeContext, fakePack } from '../sim/testing';
import type { World } from '../sim/types';
import { BOOTING_HUD, chipsFor, patchHud } from './hudModel';

const ctx = fakeContext([fakePack('dog-a', 'picky'), fakePack('dog-b', 'food-lover')]);
const world = createWorld(ctx, { seed: 7, roster: ['dog-a', 'dog-b'] });

const holding = (w: World, id: string, toy: 'ball' | null): World =>
  ({ ...w, dogs: { ...w.dogs, [id]: { ...w.dogs[id], holding: toy } } });

describe('HUD chips and toys', () => {
  it('says which toy each dog has in its mouth, or null', () => {
    const chips = chipsFor(holding(world, 'dog-b', 'ball'), ctx.packs, () => 'none');
    expect(chips.map((c) => [c.id, c.holding])).toEqual([['dog-a', null], ['dog-b', 'ball']]);
  });

  it('hands out a new model when a dog picks a toy up or sets it down, and not otherwise', () => {
    const ready = patchHud(BOOTING_HUD, { phase: 'ready', dogs: chipsFor(world, ctx.packs, () => 'none') });
    const picked = patchHud(ready, { dogs: chipsFor(holding(world, 'dog-a', 'ball'), ctx.packs, () => 'none') });
    expect(picked).not.toBe(ready);
    expect(picked.dogs.find((c) => c.id === 'dog-a')?.holding).toBe('ball');
    expect(patchHud(picked, { dogs: chipsFor(holding(world, 'dog-a', 'ball'), ctx.packs, () => 'none') })).toBe(picked);
    const setDown = patchHud(picked, { dogs: chipsFor(world, ctx.packs, () => 'none') });
    expect(setDown).not.toBe(picked);
    expect(setDown.dogs.find((c) => c.id === 'dog-a')?.holding).toBeNull();
  });
});
