import { describe, expect, it } from 'vitest';
import { devSignInFlow, devTestPackRequested, setDevSignInFlow, setDevTestPackRequested } from './flags';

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
