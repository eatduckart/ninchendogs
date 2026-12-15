/**
 * The audio engine behind createAudio(). Browser specifics arrive through AudioPlatform, so the
 * phone rules are tested without a browser:
 * - no AudioContext and no download before the first trusted gesture (iOS);
 * - every level is Web Audio gain (iOS ignores element volume);
 * - cues are never queued: before the first gesture, while hidden or with sound off they are
 *   simply not played, so a return never brings a burst of old sounds;
 * - hidden pages go quiet at once and pick up again when shown.
 */
import type { Settings } from '../config/settings';
import type { SoundCue } from '../sim/types';
import { CUE_SYNTHS, synthesizeCue } from './cues';
import { daypartAt, musicUrl } from './daypart';
import { mixFor } from './mix';
import { createMusicDeck, type MusicDeck } from './music';
import { glide } from './params';

export interface GameAudio {
  /** Call from every trusted gesture (click, pointerup, touchend, keydown); cheap once running. */
  unlock(): void;
  applySettings(settings: Settings): void;
  /** One short, quiet cue. Ignored until the first gesture, while suspended or with sound off. */
  play(cue: SoundCue): void;
  /** Plays the daypart track for `now` (device local time) and follows the day as it turns. */
  startMusic(now: Date): void;
  stopMusic(): void;
  /** Page hidden: music pauses, cues stop, the context sleeps. */
  suspend(): void;
  /** Page shown again. */
  resume(): void;
}

export interface AudioPlatform {
  /** Called only from unlock(), inside a trusted gesture. Null when Web Audio is unavailable. */
  createContext(): AudioContext | null;
  createMusicElement(): HTMLAudioElement;
  /** Platform audio-session setup, once the context exists. */
  prepareSession(): void;
  /** Developer-facing note (console); never shown to players. */
  warn(message: string, detail?: unknown): void;
}

interface Graph {
  readonly ctx: AudioContext;
  readonly master: GainNode;
  readonly music: GainNode;
  readonly effects: GainNode;
  readonly deck: MusicDeck;
}

/** At most this many cues sound at once. */
const MAX_VOICES = 3;
/** A cue may start while a resume just asked for completes; after this it is dropped, not queued. */
const WAKE_GRACE_MS = 600;
/** How often to look for a new daypart while music plays. */
const DAYPART_CHECK_MS = 60_000;
/** Settings changes ease in rather than jump. */
const SETTINGS_GLIDE_S = 0.5;

export function createAudioEngine(initial: Settings, platform: AudioPlatform): GameAudio {
  let settings = initial;
  let graph: Graph | null = null;
  /** Web Audio could not start here; the session stays quiet rather than retrying on every tap. */
  let unavailable = false;
  let musicOn = false;
  let clockOffsetMs = 0;
  let hidden = false;
  let wokeAt = Number.NEGATIVE_INFINITY;
  let daypartTimer: ReturnType<typeof setInterval> | null = null;
  const buffers = new Map<SoundCue, AudioBuffer>();
  const lastStart = new Map<SoundCue, number>();
  const voices = new Set<AudioBufferSourceNode>();

  function build(): Graph | null {
    const ctx = platform.createContext();
    if (!ctx) return null;
    platform.prepareSession();
    const master = ctx.createGain();
    const music = ctx.createGain();
    const effects = ctx.createGain();
    music.connect(master);
    effects.connect(master);
    master.connect(ctx.destination);
    const built: Graph = { ctx, master, music, effects, deck: createMusicDeck(platform.createMusicElement(), ctx, music, platform.warn) };
    applyMix(built, 0);
    return built;
  }

  function applyMix(g: Graph, seconds: number): void {
    const mix = mixFor(settings);
    const now = g.ctx.currentTime;
    glide(g.master.gain, mix.master, now, seconds);
    glide(g.music.gain, mix.music, now, seconds);
    glide(g.effects.gain, mix.effects, now, seconds);
  }

  function wake(g: Graph): void {
    if (g.ctx.state === 'running') return;
    wokeAt = Date.now();
    g.ctx.resume().catch((error: unknown) => platform.warn('Sound is waiting for the next tap.', error));
  }

  function syncMusic(): void {
    const audible = musicOn && !hidden && settings.sound && settings.music && graph !== null;
    if (audible && daypartTimer === null) daypartTimer = setInterval(syncMusic, DAYPART_CHECK_MS);
    if (!audible && daypartTimer !== null) {
      clearInterval(daypartTimer);
      daypartTimer = null;
    }
    graph?.deck.setTrack(audible ? musicUrl(daypartAt(new Date(Date.now() + clockOffsetMs))) : null);
  }

  function stopVoices(): void {
    for (const voice of voices) voice.stop();
    voices.clear();
  }

  function bufferFor(ctx: AudioContext, cue: SoundCue): AudioBuffer {
    let buffer = buffers.get(cue);
    if (!buffer) {
      const samples = synthesizeCue(cue, ctx.sampleRate);
      buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
      buffer.copyToChannel(samples, 0);
      buffers.set(cue, buffer);
    }
    return buffer;
  }

  function playCue(cue: SoundCue): void {
    const g = graph;
    if (!g || hidden || mixFor(settings).master === 0 || !Object.hasOwn(CUE_SYNTHS, cue)) return;
    const now = Date.now();
    if (g.ctx.state !== 'running' && now - wokeAt > WAKE_GRACE_MS) return;
    // A clock set backwards gives a negative gap; let that cue through rather than hold it.
    const since = now - (lastStart.get(cue) ?? Number.NEGATIVE_INFINITY);
    if ((since >= 0 && since < CUE_SYNTHS[cue].minGapMs) || voices.size >= MAX_VOICES) return;
    const source = g.ctx.createBufferSource();
    source.buffer = bufferFor(g.ctx, cue);
    source.connect(g.effects);
    source.onended = () => {
      voices.delete(source);
      source.disconnect();
    };
    voices.add(source);
    lastStart.set(cue, now);
    source.start();
  }

  /** Audio problems never reach the game loop: they become a developer note and a quiet moment. */
  const safely = <A extends unknown[]>(run: (...args: A) => void) => (...args: A): void => {
    try {
      run(...args);
    } catch (error) {
      platform.warn('A sound could not play.', error);
    }
  };

  return {
    unlock: safely(() => {
      if (unavailable) return;
      graph ??= build();
      if (!graph) {
        unavailable = true;
        return;
      }
      if (!hidden) wake(graph);
      syncMusic();
      graph.deck.unlock();
    }),
    applySettings: safely((next: Settings) => {
      settings = next;
      if (graph) applyMix(graph, SETTINGS_GLIDE_S);
      syncMusic();
    }),
    play: safely(playCue),
    startMusic: safely((now: Date) => {
      clockOffsetMs = now.getTime() - Date.now();
      musicOn = true;
      syncMusic();
    }),
    stopMusic: safely(() => {
      musicOn = false;
      syncMusic();
    }),
    suspend: safely(() => {
      if (hidden) return;
      hidden = true;
      stopVoices();
      graph?.deck.stop();
      syncMusic();
      graph?.ctx.suspend().catch(() => undefined);
    }),
    resume: safely(() => {
      if (!hidden) return;
      hidden = false;
      if (graph) wake(graph);
      syncMusic();
    }),
  };
}
