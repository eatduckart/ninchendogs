import { describe, expect, it } from 'vitest';
import { createWorld } from '../sim/world';
import { fakeContext, fakePack } from '../sim/testing';
import type { World } from '../sim/types';
import { BOOTING_HUD, chipsFor, patchHud } from './hudModel';

const packs = [fakePack('dog-a', 'picky'), fakePack('dog-b', 'food-lover')];
const ctx = fakeContext(packs);
const world = createWorld(ctx, { seed: 7, roster: ['dog-b', 'dog-a'] });

const withDog = (w: World, id: string, patch: Partial<World['dogs'][string]>): World =>
  ({ ...w, dogs: { ...w.dogs, [id]: { ...w.dogs[id], ...patch } } });

describe('HUD chips', () => {
  it('lists the dogs at home in roster order, from their packs', () => {
    const chips = chipsFor(world, ctx.packs, (pack) => pack.defaultOutfit);
    expect(chips.map((c) => [c.id, c.name])).toEqual([['dog-b', 'Test dog-b'], ['dog-a', 'Test dog-a']]);
    expect(chips.every((c) => c.want === null && c.mood === 'content' && c.outfit === 'none')).toBe(true);
  });

  it('names a want only once it is noticeable', () => {
    const ready = withDog(world, 'dog-a', { wants: { ...world.dogs['dog-a'].wants, snack: 0.6 } });
    expect(chipsFor(ready, ctx.packs, () => 'none').find((c) => c.id === 'dog-a')?.want).toBe('snack');
  });
});

describe('patchHud', () => {
  const chips = chipsFor(world, ctx.packs, () => 'none');
  const ready = patchHud(BOOTING_HUD, { phase: 'ready', dogs: chips });

  it('hands back the same model when nothing visible changed', () => {
    expect(patchHud(ready, { dogs: chipsFor(world, ctx.packs, () => 'none') })).toBe(ready);
    // Attentive moves continuously; the HUD only sees steps a player could notice.
    const nudged = withDog(world, 'dog-a', { attentive: 0.001 });
    expect(patchHud(ready, { dogs: chipsFor(nudged, ctx.packs, () => 'none') })).toBe(ready);
  });

  it('keeps the same dogs array when only the caption changes', () => {
    const next = patchHud(ready, { caption: 'A line.', dogs: chipsFor(world, ctx.packs, () => 'none') });
    expect(next).not.toBe(ready);
    expect(next.dogs).toBe(ready.dogs);
    expect(patchHud(next, { caption: null }).caption).toBeNull();
  });

  it('takes new chips when a mood changes', () => {
    const happy = withDog(world, 'dog-b', { mood: 'happy' });
    const next = patchHud(ready, { dogs: chipsFor(happy, ctx.packs, () => 'none') });
    expect(next.dogs).not.toBe(ready.dogs);
    expect(next.dogs[0].mood).toBe('happy');
  });
});
