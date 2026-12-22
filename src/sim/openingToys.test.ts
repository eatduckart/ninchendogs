import { describe, expect, it } from 'vitest';
import { devPacks, DOG_PACKS } from '../dogs/registry';
import type { DogPack } from '../dogs/types';
import { HOME, perchHeightAt } from '../scenes/home/layout';
import { distance } from './math';
import { isFree } from './navigation';
import { fakeContext } from './testing';
import { landingSpots, lyingToys, TOY_GAP_M, TOY_SIZE_M } from './tossPath';
import { createWorld } from './world';

function opening(packs: readonly DogPack[]) {
  return createWorld(fakeContext(packs), { seed: 1, roster: packs.map((p) => p.id) }).toys;
}

describe('the toys beside the basket', () => {
  it('keeps the same two starting places in either order', () => {
    for (const packs of [DOG_PACKS, [...DOG_PACKS].reverse()]) {
      const toys = opening(packs);
      const expected = Object.fromEntries(packs.map((p, i) => [p.preferences.favouriteToy, {
        pos: { x: -0.2 + 0.3 + i * 0.26, z: -0.92 }, heldBy: null, inFlight: null,
      }]));
      expect(JSON.stringify(toys)).toBe(JSON.stringify(expected));
    }
  });

  it('keeps the earlier toys in place and gives the third its own clear space by the bed', () => {
    const packs = devPacks();
    const toys = opening(packs);
    expect(toys).toMatchObject(opening(DOG_PACKS));
    expect(Object.keys(toys)).toHaveLength(3);
    const third = packs[2]!.preferences.favouriteToy;
    const moved = toys[third]!.pos;
    const clear = lyingToys(toys, third);
    const landings = landingSpots(HOME, Math.max(...packs.map((p) => p.radius)));
    expect(landings).toContainEqual(moved);
    for (const t of clear) expect(distance(moved, t.pos)).toBeGreaterThanOrEqual(TOY_SIZE_M[third] + t.reach + TOY_GAP_M);
    for (const pack of packs) {
      const id = pack.preferences.favouriteToy;
      const { pos } = toys[id]!;
      expect(isFree(pos, 0.06, HOME)).toBe(true);
      expect(perchHeightAt(HOME, pos)).toBe(0);
      for (const side of lyingToys(toys, id)) {
        expect(distance(pos, side.pos)).toBeGreaterThanOrEqual(TOY_SIZE_M[id] + side.reach);
      }
    }
  });
});
