/**
 * Device-local settings (never synced). Stored under one versioned localStorage key.
 * Reading never throws: missing or unreadable storage falls back to defaults.
 */
import type { DogId } from '../dogs/types';

export type QualitySetting = 'auto' | 'low' | 'balanced' | 'high';
export type ReducedMotionSetting = 'system' | 'on' | 'off';

export interface Settings {
  readonly sound: boolean;
  readonly music: boolean;
  /** 0..1 master volume. */
  readonly volume: number;
  readonly reducedMotion: ReducedMotionSetting;
  readonly quality: QualitySetting;
  /** Who is home today (D-G1). 'all' or a non-empty list of dog ids. */
  readonly whoIsHome: 'all' | readonly DogId[];
  readonly devMode: boolean;
}

export const SETTINGS_KEY = 'ninchendogs.settings.v1';

export const DEFAULT_SETTINGS: Settings = {
  sound: true,
  music: true,
  volume: 0.8,
  reducedMotion: 'system',
  quality: 'auto',
  whoIsHome: 'all',
  devMode: false,
};

const QUALITIES: readonly QualitySetting[] = ['auto', 'low', 'balanced', 'high'];
const MOTIONS: readonly ReducedMotionSetting[] = ['system', 'on', 'off'];

/** Accepts only well-formed values; anything else keeps the default for that field. */
export function parseSettings(raw: unknown): Settings {
  const s = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const whoIsHome = s.whoIsHome === 'all'
    ? 'all'
    : Array.isArray(s.whoIsHome) && s.whoIsHome.length > 0 && s.whoIsHome.every((v) => typeof v === 'string')
      ? (s.whoIsHome as string[])
      : DEFAULT_SETTINGS.whoIsHome;
  return {
    sound: typeof s.sound === 'boolean' ? s.sound : DEFAULT_SETTINGS.sound,
    music: typeof s.music === 'boolean' ? s.music : DEFAULT_SETTINGS.music,
    volume: typeof s.volume === 'number' && s.volume >= 0 && s.volume <= 1 ? s.volume : DEFAULT_SETTINGS.volume,
    reducedMotion: MOTIONS.includes(s.reducedMotion as ReducedMotionSetting) ? (s.reducedMotion as ReducedMotionSetting) : DEFAULT_SETTINGS.reducedMotion,
    quality: QUALITIES.includes(s.quality as QualitySetting) ? (s.quality as QualitySetting) : DEFAULT_SETTINGS.quality,
    whoIsHome,
    devMode: typeof s.devMode === 'boolean' ? s.devMode : DEFAULT_SETTINGS.devMode,
  };
}

export function loadSettings(storage: Pick<Storage, 'getItem'> | undefined = safeStorage()): Settings {
  try {
    const text = storage?.getItem(SETTINGS_KEY);
    return text ? parseSettings(JSON.parse(text)) : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

/** Returns false when the setting could not be stored (the session keeps it anyway). */
export function saveSettings(settings: Settings, storage: Pick<Storage, 'setItem'> | undefined = safeStorage()): boolean {
  try {
    storage?.setItem(SETTINGS_KEY, JSON.stringify(settings));
    return storage !== undefined;
  } catch {
    return false;
  }
}

export function prefersReducedMotion(setting: ReducedMotionSetting): boolean {
  if (setting === 'on') return true;
  if (setting === 'off') return false;
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function safeStorage(): Storage | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
}
