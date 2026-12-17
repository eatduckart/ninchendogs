/**
 * Game audio: the Home Again daypart music and the synthesised cues, mixed through Web Audio.
 * Systems play cues by SoundCue only; which cue a dog makes comes from its pack's `sounds`, so
 * nothing here knows about any particular dog.
 *
 * Integration (src/main.ts):
 *   const audio = createAudio(settings);   // nothing starts or downloads yet
 *   bindAudioLifecycle(audio);              // trusted gestures unlock; hidden pages go quiet
 *   audio.startMusic(new Date());           // once the home is on screen
 *   for (const e of world.events) if (e.kind === 'cue') audio.play(e.cue, e.dog !== null);
 *   audio.applySettings(next);              // whenever settings change
 */
import type { Settings } from '../config/settings';
import { createAudioEngine, type AudioPlatform, type GameAudio } from './engine';
import { preferPlaybackSession } from './session';

export type { GameAudio } from './engine';
export { bindAudioLifecycle } from './lifecycle';

export function createAudio(settings: Settings): GameAudio {
  return createAudioEngine(settings, browserPlatform);
}

const browserPlatform: AudioPlatform = {
  createContext() {
    if (typeof AudioContext !== 'function') return null;
    try {
      return new AudioContext({ latencyHint: 'interactive' });
    } catch (error) {
      browserPlatform.warn('Web Audio is not available here; the game stays quiet.', error);
      return null;
    }
  },
  createMusicElement: () => new Audio(),
  prepareSession: () => preferPlaybackSession(navigator),
  warn(message, detail) {
    if (detail === undefined) console.warn(`Audio: ${message}`);
    else console.warn(`Audio: ${message}`, detail);
  },
};
