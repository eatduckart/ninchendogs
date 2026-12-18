import { describe, expect, it } from 'vitest';
import { devSeed, devSignInFlow, devTestPackRequested, sessionRandomness, setDevSignInFlow, setDevTestPackRequested } from './flags';

function memory(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

describe('dev test pack flag', () => {
  it('round trips on and off', () => {
    const storage = memory();
    expect(devTestPackRequested(true, storage)).toBe(false);
    expect(setDevTestPackRequested(true, storage)).toBe(true);
    expect(devTestPackRequested(true, storage)).toBe(true);
    expect(setDevTestPackRequested(false, storage)).toBe(true);
    expect(devTestPackRequested(true, storage)).toBe(false);
  });

  it('is ignored unless dev mode is on, so ordinary play never changes', () => {
    const storage = memory();
    setDevTestPackRequested(true, storage);
    expect(devTestPackRequested(false, storage)).toBe(false);
  });

  it('reports when the choice could not be stored, and reads as off', () => {
    const unavailable = {
      getItem: () => {
        throw new Error('storage is switched off');
      },
      setItem: () => {
        throw new Error('storage is switched off');
      },
      removeItem: () => {
        throw new Error('storage is switched off');
      },
    };
    expect(setDevTestPackRequested(true, unavailable)).toBe(false);
    expect(devTestPackRequested(true, unavailable)).toBe(false);
  });
});

describe('dev sign-in flow', () => {
  it('round trips popup, redirect and automatic', () => {
    const storage = memory();
    expect(devSignInFlow(true, storage)).toBeNull();
    expect(setDevSignInFlow('redirect', storage)).toBe(true);
    expect(devSignInFlow(true, storage)).toBe('redirect');
    setDevSignInFlow('popup', storage);
    expect(devSignInFlow(true, storage)).toBe('popup');
    setDevSignInFlow(null, storage);
    expect(devSignInFlow(true, storage)).toBeNull();
  });

  it('is ignored unless dev mode is on', () => {
    const storage = memory();
    setDevSignInFlow('redirect', storage);
    expect(devSignInFlow(false, storage)).toBeNull();
  });

  it('reads anything else as automatic', () => {
    const storage = memory();
    storage.setItem('ninchendogs.dev.signInFlow.v1', 'sideways');
    expect(devSignInFlow(true, storage)).toBeNull();
  });
});

describe('dev seed', () => {
  it('reads a whole-number seed from the address only in dev mode', () => {
    expect(devSeed(true, '?dev=1&seed=42')).toBe(42);
    expect(devSeed(true, '?seed=4294967295')).toBe(4294967295);
    expect(devSeed(false, '?dev=1&seed=42')).toBeNull();
    for (const bad of ['', '?seed=', '?seed=-1', '?seed=1.5', '?seed=abc', '?seed=4294967296', '?seed=99999999999']) {
      expect(devSeed(true, bad)).toBeNull();
    }
  });

  it('leaves the session fresh without dev mode or a seed', () => {
    const fresh = { seed: () => 7, random: () => 0.25 };
    for (const [devMode, search] of [[false, '?seed=42'], [true, '?dev=1']] as const) {
      const r = sessionRandomness(devMode, search, fresh);
      expect(r.fixed).toBeNull();
      expect(r.seed).toBe(fresh.seed);
      expect(r.random).toBe(fresh.random);
    }
  });

  it('replays the same sim seed and toss draws for the same seed', () => {
    const fresh = { seed: () => 7, random: () => 0.25 };
    const a = sessionRandomness(true, '?seed=42', fresh);
    const b = sessionRandomness(true, '?seed=42', fresh);
    const c = sessionRandomness(true, '?seed=43', fresh);
    expect(a.seed()).toBe(42);
    const draws = (r: typeof a) => Array.from({ length: 5 }, () => r.random());
    const first = draws(a);
    expect(first).toEqual(draws(b));
    expect(first).not.toEqual(draws(c));
    for (const v of first) expect(v >= 0 && v < 1).toBe(true);
  });
});
