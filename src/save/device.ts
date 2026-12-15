/**
 * A random id for this device, recorded in each save as the device that last wrote it. It says
 * nothing about the player; it only tells copies from different devices apart.
 */
import { isLabel } from './schema';

export const DEVICE_KEY = 'ninchendogs.device.v1';

type DeviceStorage = Pick<Storage, 'getItem' | 'setItem'>;

/** One id for this visit when storage refuses, so every save written this visit agrees. */
let visitDevice: string | undefined;

/** The stored id, or a new one stored for next time. `null` storage means none is available. Never throws. */
export function deviceId(storage: DeviceStorage | null = browserStorage()): string {
  try {
    const stored = storage?.getItem(DEVICE_KEY);
    if (stored && isLabel(stored)) return stored;
    if (storage) {
      const id = randomDeviceId();
      storage.setItem(DEVICE_KEY, id);
      return id;
    }
  } catch {
    // Storage refused: fall through to an id for this visit only.
  }
  visitDevice ??= randomDeviceId();
  return visitDevice;
}

function randomDeviceId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function browserStorage(): DeviceStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}
