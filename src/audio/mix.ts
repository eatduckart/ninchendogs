/**
 * Settings to bus gains. Pure, so the mapping is tested without a browser.
 *
 * Levels follow the earlier game's approved balance: music sits quietly under the cues, and at
 * the default volume the music bus lands close to that game's music level.
 */
import type { Settings } from '../config/settings';

/** Music bus gain before the player's volume: quiet, never startling. */
export const MUSIC_LEVEL = 0.5;
/** Effects bus gain before the player's volume. */
export const EFFECTS_LEVEL = 0.6;
/** Dog-sounds bus gain before the player's volume: the level those cues had on the effects bus. */
export const DOG_SOUNDS_LEVEL = EFFECTS_LEVEL;

export interface Mix {
  readonly master: number;
  readonly music: number;
  readonly effects: number;
  /** The dogs' own synthetic sounds. */
  readonly dogSounds: number;
}

/**
 * Each switch quiets only its own bus: `sound` the effects, `music` the music and `dogSounds`
 * the dogs. The volume slider sets the master: it is squared (an audio taper) so equal steps on
 * the slider sound like equal steps, and it is clamped to 0..1 so a stray value can never make
 * anything loud.
 */
export function mixFor(settings: Pick<Settings, 'sound' | 'music' | 'dogSounds' | 'volume'>): Mix {
  const volume = Number.isFinite(settings.volume) ? Math.min(1, Math.max(0, settings.volume)) : 0;
  return {
    master: volume * volume,
    music: settings.music ? MUSIC_LEVEL : 0,
    effects: settings.sound ? EFFECTS_LEVEL : 0,
    dogSounds: settings.dogSounds ? DOG_SOUNDS_LEVEL : 0,
  };
}
