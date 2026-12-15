/**
 * Turns the player's settings into what the 3D view takes. "Automatic" graphics start at the
 * balanced tier and step down only on clearly small devices, so a phone never starts on more
 * than it can comfortably draw.
 */
import type { QualitySetting } from '../config/settings';
import type { Quality } from '../engine/types';

export interface DeviceHints {
  /** navigator.hardwareConcurrency, when the browser says. */
  readonly cores?: number;
  /** navigator.deviceMemory in GB (Chromium only), when the browser says. */
  readonly memoryGB?: number;
}

export function resolveQuality(setting: QualitySetting, device: DeviceHints): Quality {
  if (setting !== 'auto') return setting;
  const small = (device.memoryGB !== undefined && device.memoryGB <= 2) || (device.cores !== undefined && device.cores <= 2);
  return small ? 'low' : 'balanced';
}

export function browserDeviceHints(): DeviceHints {
  const nav = navigator as Navigator & { readonly deviceMemory?: number };
  return {
    cores: Number.isFinite(nav.hardwareConcurrency) ? nav.hardwareConcurrency : undefined,
    memoryGB: Number.isFinite(nav.deviceMemory) ? nav.deviceMemory : undefined,
  };
}
