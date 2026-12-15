import { describe, expect, it } from 'vitest';
import { DEVICE_KEY, deviceId } from './device';
import { isLabel } from './schema';

function memoryStorage(initial: Record<string, string> = {}) {
  const items = new Map(Object.entries(initial));
  return {
    items,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
  };
}

describe('deviceId', () => {
  it('creates a random id once and reuses it', () => {
    const storage = memoryStorage();
    const first = deviceId(storage);
    expect(isLabel(first)).toBe(true);
    expect(storage.items.get(DEVICE_KEY)).toBe(first);
    expect(deviceId(storage)).toBe(first);
    expect(deviceId(memoryStorage())).not.toBe(first);
  });

  it('replaces a stored value that is not a usable id', () => {
    const storage = memoryStorage({ [DEVICE_KEY]: 'not a usable id' });
    const id = deviceId(storage);
    expect(id).not.toBe('not a usable id');
    expect(storage.items.get(DEVICE_KEY)).toBe(id);
  });

  it('keeps one id for the visit when storage is missing or refuses', () => {
    const refusing = {
      getItem: (): string | null => { throw new Error('storage refused'); },
      setItem: (): void => { throw new Error('storage refused'); },
    };
    const id = deviceId(null);
    expect(isLabel(id)).toBe(true);
    expect(deviceId(null)).toBe(id);
    expect(deviceId(refusing)).toBe(id);
  });
});
