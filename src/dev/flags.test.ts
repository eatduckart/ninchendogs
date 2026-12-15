import { describe, expect, it } from 'vitest';
import { devTestPackRequested, setDevTestPackRequested } from './flags';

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
