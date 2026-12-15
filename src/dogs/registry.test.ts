import { describe, expect, it } from 'vitest';
import { DOG_PACKS, devPacks, packById, rosterFor } from './registry';

const devOnly = devPacks().filter((pack) => !DOG_PACKS.includes(pack));

describe('dog registry', () => {
  it('lists at least two dogs, each once', () => {
    expect(DOG_PACKS.length).toBeGreaterThanOrEqual(2);
    expect(new Set(DOG_PACKS.map((pack) => pack.id)).size).toBe(DOG_PACKS.length);
  });

  it('adds developer-only dogs after the roster, never inside it', () => {
    expect(devOnly.length).toBeGreaterThan(0);
    expect(devPacks().slice(0, DOG_PACKS.length)).toEqual(DOG_PACKS);
  });

  it('finds roster dogs by id, and developer-only dogs only when asked', () => {
    for (const pack of DOG_PACKS) expect(packById(pack.id)).toBe(pack);
    expect(packById('no-such-dog')).toBeUndefined();
    for (const pack of devOnly) {
      expect(packById(pack.id)).toBeUndefined();
      expect(packById(pack.id, devPacks())).toBe(pack);
    }
  });

  it('brings everyone home for "all"', () => {
    expect(rosterFor('all')).toEqual(DOG_PACKS);
  });

  it('brings only the chosen dogs, in roster order', () => {
    const [first, second] = DOG_PACKS;
    expect(rosterFor([second!.id])).toEqual([second]);
    expect(rosterFor([second!.id, first!.id])).toEqual([first, second]);
  });

  it('ignores unknown ids and never leaves the home empty', () => {
    expect(rosterFor(['no-such-dog'])).toEqual(DOG_PACKS);
    expect(rosterFor([])).toEqual(DOG_PACKS);
    for (const pack of devOnly) {
      expect(rosterFor([pack.id])).toEqual(DOG_PACKS);
      expect(rosterFor([pack.id], devPacks())).toEqual([pack]);
    }
  });
});
