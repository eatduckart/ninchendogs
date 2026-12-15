import { describe, expect, test } from 'vitest';
import { canUntick, dogsAtHome, sameChoice, toggleDog, type HomeChoice } from './whoIsHome';

const roster = ['a', 'b', 'c'] as const;

/** Small seeded generator, so the long-run check is the same on every machine. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("who's home today", () => {
  test('everyone means every dog in the roster, in roster order', () => {
    expect(dogsAtHome('all', roster)).toEqual(['a', 'b', 'c']);
    expect(dogsAtHome(['c', 'a'], roster)).toEqual(['a', 'c']);
  });

  test('unticking a dog keeps the others ticked', () => {
    expect(toggleDog('all', roster, 'b')).toEqual(['a', 'c']);
    expect(toggleDog(['a', 'c'], roster, 'a')).toEqual(['c']);
  });

  test('at least one dog always stays ticked', () => {
    expect(canUntick(['c'], roster, 'c')).toBe(false);
    expect(canUntick(['b', 'c'], roster, 'c')).toBe(true);
    expect(toggleDog(['c'], roster, 'c')).toEqual(['c']);
    expect(toggleDog('all', ['solo'], 'solo')).toBe('all');
  });

  test('bringing everyone back home is stored as everyone', () => {
    expect(toggleDog(['a', 'c'], roster, 'b')).toBe('all');
  });

  test('dogs that are no longer in the roster are ignored', () => {
    expect(dogsAtHome(['not-listed', 'b'], roster)).toEqual(['b']);
    expect(dogsAtHome(['not-listed'], roster)).toEqual(['a', 'b', 'c']);
    expect(toggleDog(['b'], roster, 'not-listed')).toEqual(['b']);
  });

  test('a dog added to the roster later is home when everyone is', () => {
    expect(dogsAtHome('all', [...roster, 'd'])).toEqual(['a', 'b', 'c', 'd']);
  });

  test('the home is never empty, whatever is tapped', () => {
    const random = mulberry32(20261215);
    for (let size = 1; size <= 5; size += 1) {
      const dogs = Array.from({ length: size }, (_, i) => `dog-${i}`);
      let choice: HomeChoice = 'all';
      for (let step = 0; step < 500; step += 1) {
        const id = dogs[Math.floor(random() * size)] ?? 'dog-0';
        choice = random() < 0.1 ? 'all' : toggleDog(choice, dogs, id);
        expect(choice === 'all' || choice.length > 0).toBe(true);
        expect(dogsAtHome(choice, dogs).length).toBeGreaterThan(0);
        if (choice !== 'all') expect(choice.length).toBeLessThan(size);
      }
    }
  });

  test('choices compare by the dogs they name', () => {
    expect(sameChoice('all', 'all')).toBe(true);
    expect(sameChoice(['a'], ['a'])).toBe(true);
    expect(sameChoice(['a'], 'all')).toBe(false);
    expect(sameChoice(['a', 'b'], ['a'])).toBe(false);
  });
});
