import { describe, expect, it } from 'vitest';
import { FOOD_IDS } from '../game/ids';
import { COUNTER_KEYS, randomSave, seeded } from './fixtures';
import { joinChange, mergeSaves, sameProgress, stampSave } from './merge';
import { canonicalJson, dogEntry, emptySave, parseSave } from './schema';
import type { SaveV1 } from './types';

const ROUNDS = 400;
const same = (a: SaveV1, b: SaveV1): boolean => canonicalJson(a) === canonicalJson(b);

function triples(seed: number): [SaveV1, SaveV1, SaveV1][] {
  const r = seeded(seed);
  return Array.from({ length: ROUNDS }, () => [randomSave(r), randomSave(r), randomSave(r)]);
}

describe('mergeSaves laws', () => {
  it('is commutative', () => {
    for (const [a, b] of triples(1)) expect(same(mergeSaves(a, b), mergeSaves(b, a))).toBe(true);
  });

  it('is associative', () => {
    for (const [a, b, c] of triples(2)) {
      expect(same(mergeSaves(mergeSaves(a, b), c), mergeSaves(a, mergeSaves(b, c)))).toBe(true);
    }
  });

  it('is idempotent', () => {
    for (const [a, b] of triples(3)) {
      expect(same(mergeSaves(a, a), a)).toBe(true);
      const ab = mergeSaves(a, b);
      expect(same(mergeSaves(ab, b), ab)).toBe(true);
    }
  });

  it('always produces a save that parses back unchanged', () => {
    for (const [a, b] of triples(4)) {
      const merged = mergeSaves(a, b);
      const parsed = parseSave(merged);
      expect(parsed).not.toBeNull();
      expect(same(parsed!, merged)).toBe(true);
    }
  });

  it('keeps everything either side had', () => {
    for (const [a, b] of triples(5)) {
      const m = mergeSaves(a, b);
      for (const side of [a, b]) {
        expect(m.rev).toBeGreaterThanOrEqual(side.rev);
        expect(m.updatedAt).toBeGreaterThanOrEqual(side.updatedAt);
        expect(m.createdAt).toBeLessThanOrEqual(side.createdAt);
        for (const id of side.seen) expect(m.seen).toContain(id);
        for (const food of FOOD_IDS) {
          const had = side.pantry[food];
          if (had !== undefined) expect(m.pantry[food]).toBeGreaterThanOrEqual(had);
        }
        for (const id of Object.keys(side.dogs)) {
          const before = dogEntry(side.dogs, id)!;
          const after = dogEntry(m.dogs, id);
          expect(after).toBeDefined();
          for (const key of COUNTER_KEYS) expect(after![key]).toBeGreaterThanOrEqual(before[key]);
          expect(after!.outfitChosenAt).toBeGreaterThanOrEqual(before.outfitChosenAt);
        }
        if (side.householdId !== null) expect(m.householdId).not.toBeNull();
      }
    }
  });
});

describe('mergeSaves choices', () => {
  const base = emptySave('device-a', 'build-1', 100);
  const withOutfit = (outfit: string, outfitChosenAt: number): SaveV1 => ({
    ...base,
    dogs: { 'dog-a': { bond: 0, meals: 0, drinks: 0, pets: 0, plays: 0, outfit, outfitChosenAt } },
  });

  it('keeps the outfit chosen most recently, whichever side it is on', () => {
    expect(mergeSaves(withOutfit('sweater', 5), withOutfit('none', 9)).dogs['dog-a']?.outfit).toBe('none');
    expect(mergeSaves(withOutfit('none', 9), withOutfit('sweater', 5)).dogs['dog-a']?.outfit).toBe('none');
  });

  it('breaks an exact outfit tie the same way on every device', () => {
    expect(mergeSaves(withOutfit('none', 5), withOutfit('sweater', 5)).dogs['dog-a']?.outfit).toBe('sweater');
    expect(mergeSaves(withOutfit('sweater', 5), withOutfit('none', 5)).dogs['dog-a']?.outfit).toBe('sweater');
  });

  it('takes device and build from the higher revision', () => {
    const older = { ...base, rev: 2, device: 'device-z', build: 'build-9' };
    const newer = { ...base, rev: 3, device: 'device-a', build: 'build-1' };
    const merged = mergeSaves(older, newer);
    expect([merged.rev, merged.device, merged.build]).toEqual([3, 'device-a', 'build-1']);
  });

  it('never drops a household id', () => {
    expect(mergeSaves({ ...base, householdId: 'home-1' }, base).householdId).toBe('home-1');
    expect(mergeSaves(base, { ...base, householdId: 'home-1' }).householdId).toBe('home-1');
  });
});

describe('joinChange', () => {
  const start = emptySave('device-a', 'build-1', 100);

  it('keeps what a change adds', () => {
    const next = joinChange(start, (s) => ({ ...s, seen: ['hint.pet'] }));
    expect(next?.seen).toEqual(['hint.pet']);
  });

  it('never lets a change take progress away', () => {
    const fed: SaveV1 = { ...start, dogs: { 'dog-a': { bond: 5, meals: 5, drinks: 0, pets: 0, plays: 0, outfit: 'seasonal', outfitChosenAt: 0 } } };
    const next = joinChange(fed, (s) => ({ ...s, dogs: {}, seen: [] }));
    expect(next && same(next, fed)).toBe(true);
  });

  it('skips a change that throws or returns something that is not a save', () => {
    expect(joinChange(start, () => { throw new Error('change failed'); })).toBeNull();
    expect(joinChange(start, (s) => ({ ...s, rev: -1 }))).toBeNull();
  });

  it('returns the same save when the change returns it unchanged', () => {
    expect(joinChange(start, (s) => s)).toBe(start);
  });
});

describe('stampSave', () => {
  it('moves the revision up and never moves updatedAt back', () => {
    const save = { ...emptySave('device-a', 'build-1', 500), rev: 7 };
    const stamped = stampSave(save, { device: 'device-b', build: 'build-2' }, 100);
    expect([stamped.rev, stamped.updatedAt, stamped.device, stamped.build]).toEqual([8, 500, 'device-b', 'build-2']);
    expect(stampSave(save, { device: 'device-b', build: 'build-2' }, 900).updatedAt).toBe(900);
  });
});

describe('sameProgress', () => {
  const base = emptySave('device-a', 'build-1', 10);
  const fed: SaveV1 = { ...base, dogs: { 'dog-a': { bond: 1, meals: 1, drinks: 0, pets: 0, plays: 0, outfit: 'seasonal', outfitChosenAt: 0 } } };

  it('ignores rev, updatedAt, device and build', () => {
    expect(sameProgress(fed, { ...fed, rev: 9, updatedAt: 99, device: 'device-b', build: 'build-2' })).toBe(true);
    expect(sameProgress(fed, stampSave(fed, { device: 'device-b', build: 'build-2' }, 500))).toBe(true);
  });

  it('sees each of dogs, pantry, seen, createdAt and householdId', () => {
    expect(sameProgress(fed, base)).toBe(false);
    expect(sameProgress(fed, { ...fed, pantry: { [FOOD_IDS[0]]: 1 } })).toBe(false);
    expect(sameProgress(fed, { ...fed, seen: ['first-meal'] })).toBe(false);
    expect(sameProgress(fed, { ...fed, createdAt: 9 })).toBe(false);
    expect(sameProgress(fed, { ...fed, householdId: 'home-1' })).toBe(false);
  });

  it('reads seen as the set it is', () => {
    expect(sameProgress({ ...fed, seen: ['a1', 'b2'] }, { ...fed, seen: ['b2', 'a1'] })).toBe(true);
  });
});
