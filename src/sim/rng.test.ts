import { describe, expect, it } from 'vitest';
import { nextRandom, pickWeighted, randomRange, streamSeed } from './rng';

describe('seeded streams', () => {
  it('give the same draws for the same seed and key, and independent draws per key', () => {
    expect(streamSeed(42, 'dog:a')).toBe(streamSeed(42, 'dog:a'));
    expect(streamSeed(42, 'dog:a')).not.toBe(streamSeed(42, 'dog:b'));
    expect(streamSeed(42, 'dog:a')).not.toBe(streamSeed(43, 'dog:a'));
    expect(streamSeed(0, '')).not.toBe(0);
  });

  it('stay in [0, 1) and are JSON-safe uint32 states', () => {
    let s = streamSeed(1, 'x');
    for (let i = 0; i < 10_000; i++) {
      const [u, next] = nextRandom(s);
      expect(u).toBeGreaterThanOrEqual(0);
      expect(u).toBeLessThan(1);
      expect(Number.isInteger(next) && next >= 0 && next < 2 ** 32).toBe(true);
      s = next;
    }
    const [v] = randomRange(s, 2, 3);
    expect(v).toBeGreaterThanOrEqual(2);
    expect(v).toBeLessThan(3);
  });

  it('weighted picks never choose a zero, negative or broken weight', () => {
    let s = streamSeed(5, 'pick');
    const seen = new Set<string>();
    for (let i = 0; i < 2000; i++) {
      const [k, next] = pickWeighted(s, { a: 1, b: 0, c: -2, d: Number.NaN, e: 3 });
      seen.add(String(k));
      s = next;
    }
    expect([...seen].sort()).toEqual(['a', 'e']);
    expect(pickWeighted(s, { a: 0 })[0]).toBeNull();
  });
});
