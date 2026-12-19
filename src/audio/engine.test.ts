import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, type Settings } from '../config/settings';
import { musicUrl } from './daypart';
import { createAudioEngine, type AudioPlatform } from './engine';

/** Records where an AudioParam is heading; enough to check every level the engine sets. */
class FakeParam {
  value = 1;
  target = 1;
  cancelScheduledValues(): this {
    return this;
  }
  setValueAtTime(value: number): this {
    this.value = value;
    this.target = value;
    return this;
  }
  setTargetAtTime(value: number): this {
    this.target = value;
    return this;
  }
}

class FakeNode {
  readonly gain = new FakeParam();
  output: unknown = null;
  connect<T>(node: T): T {
    this.output = node;
    return node;
  }
  disconnect(): void {
    this.output = null;
  }
}

class FakeSource extends FakeNode {
  buffer: unknown = null;
  onended: (() => void) | null = null;
  started = false;
  stopped = false;
  start(): void {
    this.started = true;
  }
  stop(): void {
    this.stopped = true;
  }
}

class FakeContext {
  state: AudioContextState = 'suspended';
  currentTime = 0;
  readonly sampleRate = 48000;
  readonly destination = new FakeNode();
  readonly gains: FakeNode[] = [];
  readonly sources: FakeSource[] = [];
  readonly mediaSource = new FakeNode();
  resumes = 0;
  suspends = 0;
  /** Set to make resume() hang, as a phone does while it waits for a tap. */
  holdResume = false;
  createGain(): FakeNode {
    const node = new FakeNode();
    this.gains.push(node);
    return node;
  }
  createBuffer(_channels: number, length: number, sampleRate: number): object {
    return { length, sampleRate, copyToChannel: () => undefined };
  }
  createBufferSource(): FakeSource {
    const source = new FakeSource();
    this.sources.push(source);
    return source;
  }
  createMediaElementSource(): FakeNode {
    return this.mediaSource;
  }
  resume(): Promise<void> {
    this.resumes++;
    if (this.holdResume) return new Promise(() => undefined);
    this.state = 'running';
    return Promise.resolve();
  }
  suspend(): Promise<void> {
    this.suspends++;
    this.state = 'suspended';
    return Promise.resolve();
  }
}

class FakeMusicElement extends EventTarget {
  readonly ownerDocument = { defaultView: { navigator: { onLine: true } } };
  readonly loads: string[] = [];
  set src(url: string) {
    this.loads.push(url);
  }
  get src(): string {
    return this.loads.at(-1) ?? '';
  }
  loop = false;
  preload = '';
  paused = true;
  error = null;
  /** The src at each play() call. */
  readonly plays: string[] = [];
  /** Set to make play() refuse, as iOS does outside a gesture. */
  refuse = false;
  play(): Promise<void> {
    this.plays.push(this.src);
    if (this.refuse) return Promise.reject(new DOMException('Waiting for a tap', 'NotAllowedError'));
    this.paused = false;
    return Promise.resolve();
  }
  pause(): void {
    this.paused = true;
  }
}

const MORNING = musicUrl('morning', '/');
const MIDDAY = musicUrl('midday', '/');
const EVENING = musicUrl('evening', '/');
const at = (hour: number, minute = 0): Date => new Date(2026, 11, 26, hour, minute);
const settle = async (): Promise<void> => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

function setup(settings: Settings = DEFAULT_SETTINGS) {
  const ctx = new FakeContext();
  const element = new FakeMusicElement();
  const notes: string[] = [];
  const platform = {
    contexts: 0,
    sessions: 0,
    createContext() {
      platform.contexts++;
      return ctx as unknown as AudioContext;
    },
    createMusicElement: () => element as unknown as HTMLAudioElement,
    prepareSession() {
      platform.sessions++;
    },
    warn: (message: string) => {
      notes.push(message);
    },
  } satisfies AudioPlatform & Record<string, unknown>;
  const audio = createAudioEngine(settings, platform);
  /**
   * Bus nodes, found by how they are wired; only the two cue buses, which are wired alike, are
   * told apart by creation order (effects first, then the dogs' sounds).
   */
  const buses = () => {
    const master = ctx.gains.find((node) => node.output === ctx.destination);
    const fade = ctx.mediaSource.output as FakeNode;
    const music = fade.output as FakeNode;
    const [effects, dogSounds, ...others] = ctx.gains.filter((node) => node.output === master && node !== music);
    if (!master || !effects || !dogSounds || others.length > 0) throw new Error('The audio graph is not wired as expected');
    return { master, music, effects, dogSounds, fade };
  };
  return { audio, ctx, element, platform, notes, buses };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(at(8));
});

afterEach(() => {
  vi.useRealTimers();
});

describe('before the first gesture', () => {
  it('creates no audio context and downloads nothing', () => {
    const { audio, platform, element, ctx } = setup();
    audio.startMusic(at(8));
    audio.play('bark');
    audio.applySettings({ ...DEFAULT_SETTINGS, volume: 0.4 });
    audio.resume();
    vi.advanceTimersByTime(5 * 60_000);
    expect(platform.contexts).toBe(0);
    expect(element.src).toBe('');
    expect(element.plays).toEqual([]);
    expect(ctx.sources).toEqual([]);
  });
});

describe('the first gesture', () => {
  it('creates and resumes the context and starts the daypart track inside the gesture', () => {
    const { audio, platform, ctx, element } = setup();
    audio.startMusic(at(8));
    audio.unlock();
    expect(platform.contexts).toBe(1);
    expect(platform.sessions).toBe(1);
    expect(ctx.resumes).toBe(1);
    expect(element.plays).toEqual([MORNING]);
    expect(element.loop).toBe(true);
  });

  it('is cheap to repeat: one context, one download', () => {
    const { audio, platform, element } = setup();
    audio.startMusic(at(8));
    for (let i = 0; i < 5; i++) audio.unlock();
    expect(platform.contexts).toBe(1);
    expect(element.plays).toEqual([MORNING]);
  });

  it('without music yet, authorises the element and downloads nothing', () => {
    const { audio, element } = setup();
    audio.unlock();
    expect(element.plays).toEqual(['']);
    expect(element.paused).toBe(true);
    audio.startMusic(at(12));
    expect(element.plays).toEqual(['', MIDDAY]);
  });

  it('retries on the next tap when the browser holds a start back', async () => {
    const { audio, element } = setup();
    element.refuse = true;
    audio.unlock();
    audio.startMusic(at(8));
    await settle();
    expect(element.paused).toBe(true);
    element.refuse = false;
    audio.unlock();
    expect(element.plays).toEqual(['', MORNING, MORNING]);
    expect(element.paused).toBe(false);
  });
});

describe('music after an interruption', () => {
  it('waits for a tap back online and reloads once, even if the element still reports playing', () => {
    const { audio, element, buses, platform } = setup();
    audio.startMusic(at(8));
    audio.unlock();
    element.ownerDocument.defaultView.navigator.onLine = false;
    element.dispatchEvent(new Event('error'));
    for (let i = 0; i < 5; i++) audio.unlock();
    element.ownerDocument.defaultView.navigator.onLine = true;
    vi.advanceTimersByTime(60_000);
    expect(element.loads).toEqual([MORNING]);
    buses().fade.gain.value = 1;
    for (let i = 0; i < 5; i++) audio.unlock();
    expect(element.loads).toEqual([MORNING, MORNING]);
    expect(element.plays).toEqual([MORNING, MORNING]);
    expect(platform.contexts).toBe(1);
    expect(buses().fade.gain.value).toBe(0);
    expect(buses().fade.gain.target).toBe(1);
  });

  it('stays quiet after a second media error until a fresh start', () => {
    const { audio, element } = setup();
    audio.startMusic(at(8));
    audio.unlock();
    for (let i = 0; i < 5; i++) {
      element.pause();
      element.dispatchEvent(new Event('error'));
      audio.unlock();
      vi.advanceTimersByTime(60_000);
    }
    expect(element.loads).toEqual([MORNING, MORNING]);
    expect(element.plays).toEqual([MORNING, MORNING]);
    audio.applySettings({ ...DEFAULT_SETTINGS, music: false });
    vi.advanceTimersByTime(1000);
    audio.unlock();
    expect(element.loads).toHaveLength(2);
    audio.applySettings(DEFAULT_SETTINGS);
    expect(element.loads).toHaveLength(3);
    element.dispatchEvent(new Event('error'));
    audio.unlock();
    expect(element.loads).toHaveLength(4);
  });

  it('keeps the current track through a late play response, a daypart change and a hidden page', async () => {
    const { audio, element } = setup();
    let rejectEarlier!: (error: DOMException) => void;
    const earlier = new Promise<void>((_, reject) => { rejectEarlier = reject; });
    vi.spyOn(element, 'play').mockReturnValueOnce(earlier);
    audio.startMusic(at(8));
    audio.unlock();
    element.dispatchEvent(new Event('error'));
    audio.unlock();
    audio.startMusic(at(12));
    element.dispatchEvent(new Event('error'));
    audio.unlock();
    expect(element.loads).toEqual([MORNING, MORNING]);
    vi.advanceTimersByTime(2000);
    rejectEarlier(new DOMException('Earlier track', 'NotSupportedError'));
    await settle();
    audio.unlock();
    expect(element.loads).toEqual([MORNING, MORNING, MIDDAY]);
    element.dispatchEvent(new Event('error'));
    audio.suspend();
    audio.unlock();
    expect(element.loads).toHaveLength(3);
    audio.resume();
    expect(element.loads).toEqual([MORNING, MORNING, MIDDAY, MIDDAY]);
  });
});

describe('levels', () => {
  it('sets every bus from the settings and follows changes', () => {
    const { audio, buses } = setup({ ...DEFAULT_SETTINGS, volume: 0.5 });
    audio.unlock();
    expect(buses().master.gain.target).toBe(0.25);
    expect(buses().music.gain.target).toBe(0.5);
    expect(buses().effects.gain.target).toBe(0.6);
    expect(buses().dogSounds.gain.target).toBe(0.6);
    audio.applySettings({ ...DEFAULT_SETTINGS, volume: 1, sound: false });
    expect(buses().master.gain.target).toBe(1);
    expect(buses().effects.gain.target).toBe(0);
    expect(buses().dogSounds.gain.target).toBe(0.6);
    audio.applySettings({ ...DEFAULT_SETTINGS, volume: 1, dogSounds: false });
    expect(buses().effects.gain.target).toBe(0.6);
    expect(buses().dogSounds.gain.target).toBe(0);
    audio.applySettings({ ...DEFAULT_SETTINGS, volume: 0 });
    expect(buses().master.gain.target).toBe(0);
    audio.applySettings({ ...DEFAULT_SETTINGS, volume: 1 });
    expect(buses().master.gain.target).toBe(1);
  });

  it('keeps the music playing when sound effects and dog sounds are off', () => {
    const { audio, element, buses } = setup();
    audio.startMusic(at(8));
    audio.unlock();
    audio.applySettings({ ...DEFAULT_SETTINGS, sound: false, dogSounds: false });
    vi.advanceTimersByTime(1000);
    expect(element.paused).toBe(false);
    expect(element.plays).toEqual([MORNING]);
    expect(buses().master.gain.target).toBeGreaterThan(0);
    expect(buses().music.gain.target).toBe(0.5);
    expect(buses().fade.gain.target).toBe(1);
  });

  it('fades music in from silence', () => {
    const { audio, buses } = setup();
    audio.startMusic(at(8));
    audio.unlock();
    expect(buses().fade.gain.value).toBe(0);
    expect(buses().fade.gain.target).toBe(1);
  });

  it('music off fades out and then pauses; music on picks it up again', () => {
    const { audio, element, buses } = setup();
    audio.startMusic(at(8));
    audio.unlock();
    audio.applySettings({ ...DEFAULT_SETTINGS, music: false });
    expect(buses().music.gain.target).toBe(0);
    expect(buses().fade.gain.target).toBe(0);
    expect(element.paused).toBe(false);
    vi.advanceTimersByTime(1000);
    expect(element.paused).toBe(true);
    audio.applySettings(DEFAULT_SETTINGS);
    expect(element.paused).toBe(false);
    expect(element.plays).toEqual([MORNING, MORNING]);
    expect(buses().fade.gain.target).toBe(1);
  });
});

describe('dayparts', () => {
  it('fades through silence into the next track when the daypart turns', () => {
    vi.setSystemTime(at(10, 59));
    const { audio, element, buses } = setup();
    audio.startMusic(new Date());
    audio.unlock();
    expect(element.src).toBe(MORNING);
    // The fake never ramps on its own: say the fade-in finished and the fade-out lagged behind.
    buses().fade.gain.value = 1;
    vi.advanceTimersByTime(60_000);
    expect(buses().fade.gain.target).toBe(0);
    expect(element.src).toBe(MORNING);
    vi.advanceTimersByTime(2000);
    expect(element.src).toBe(MIDDAY);
    expect(element.plays).toEqual([MORNING, MIDDAY]);
    // A new track always begins from silence.
    expect(buses().fade.gain.value).toBe(0);
    expect(buses().fade.gain.target).toBe(1);
  });

  it('follows the clock it was started with', () => {
    const { audio, element } = setup();
    audio.startMusic(at(18));
    audio.unlock();
    expect(element.src).toBe(EVENING);
  });

  it('stopMusic fades out and pauses', () => {
    const { audio, element } = setup();
    audio.startMusic(at(8));
    audio.unlock();
    audio.stopMusic();
    vi.advanceTimersByTime(1000);
    expect(element.paused).toBe(true);
    vi.advanceTimersByTime(10 * 60_000);
    expect(element.plays).toEqual([MORNING]);
  });
});

describe('cues', () => {
  it('plays one voice per cue on its own bus and drops repeats inside the gap', () => {
    const { audio, ctx, buses } = setup();
    audio.unlock();
    audio.play('bark');
    audio.play('bark');
    expect(ctx.sources).toHaveLength(1);
    expect(ctx.sources[0].started).toBe(true);
    expect(ctx.sources[0].output).toBe(buses().dogSounds);
    audio.play('bowl');
    expect(ctx.sources[1].output).toBe(buses().effects);
    vi.advanceTimersByTime(3000);
    audio.play('bark');
    expect(ctx.sources).toHaveLength(3);
  });

  it('each switch quiets only its own cues', () => {
    const { audio, ctx, buses } = setup({ ...DEFAULT_SETTINGS, sound: false });
    audio.unlock();
    audio.play('bowl');
    audio.play('huff');
    expect(ctx.sources).toHaveLength(1);
    expect(ctx.sources[0].output).toBe(buses().dogSounds);
    audio.applySettings({ ...DEFAULT_SETTINGS, dogSounds: false });
    audio.play('snuffle');
    audio.play('pat');
    expect(ctx.sources).toHaveLength(2);
    expect(ctx.sources[1].output).toBe(buses().effects);
  });

  it('quiets a squeak a dog makes with the dog sounds, and keeps the toy\'s squeak with the effects', () => {
    const { audio, ctx, buses } = setup({ ...DEFAULT_SETTINGS, dogSounds: false });
    audio.unlock();
    audio.play('squeak', true);
    expect(ctx.sources).toEqual([]);
    audio.play('squeak');
    expect(ctx.sources).toHaveLength(1);
    expect(ctx.sources[0].output).toBe(buses().effects);
    audio.play('pat', true);
    expect(ctx.sources[1].output).toBe(buses().effects);
  });

  it('never sounds more than three cues at once', () => {
    const { audio, ctx } = setup();
    audio.unlock();
    for (const cue of ['bowl', 'water', 'squeak', 'pat'] as const) audio.play(cue);
    expect(ctx.sources).toHaveLength(3);
    ctx.sources[0].onended?.();
    audio.play('pat');
    expect(ctx.sources).toHaveLength(4);
  });

  it('drops cues rather than queueing them while hidden or with their switch off', () => {
    const { audio, ctx } = setup();
    audio.unlock();
    audio.suspend();
    audio.play('bowl');
    audio.resume();
    audio.applySettings({ ...DEFAULT_SETTINGS, sound: false });
    audio.play('bowl');
    audio.applySettings({ ...DEFAULT_SETTINGS, volume: 0 });
    audio.play('bowl');
    expect(ctx.sources).toEqual([]);
  });

  it('lets the first tap sound while the context wakes, but never a stale cue later', () => {
    const { audio, ctx } = setup();
    ctx.holdResume = true;
    audio.unlock();
    audio.play('bowl');
    expect(ctx.sources).toHaveLength(1);
    vi.advanceTimersByTime(2000);
    audio.play('water');
    expect(ctx.sources).toHaveLength(1);
  });
});

describe('hidden page', () => {
  it('pauses music, stops cues and sleeps the context; showing the page brings music back', () => {
    const { audio, ctx, element, buses } = setup();
    audio.startMusic(at(8));
    audio.unlock();
    audio.play('snuffle');
    audio.suspend();
    expect(element.paused).toBe(true);
    expect(ctx.sources[0].stopped).toBe(true);
    expect(ctx.suspends).toBe(1);
    audio.suspend();
    expect(ctx.suspends).toBe(1);
    // A real context sleeps before it renders the drop to silence, so the level can still read high.
    buses().fade.gain.value = 1;
    audio.resume();
    expect(ctx.resumes).toBe(2);
    expect(element.plays).toEqual([MORNING, MORNING]);
    expect(buses().fade.gain.value).toBe(0);
    expect(buses().fade.gain.target).toBe(1);
  });

  it('comes back to the right daypart after a long time away', () => {
    const { audio, element } = setup();
    audio.startMusic(new Date());
    audio.unlock();
    audio.suspend();
    vi.setSystemTime(at(19));
    audio.resume();
    expect(element.src).toBe(EVENING);
  });
});

describe('robustness', () => {
  it('keeps audio problems away from the game loop', () => {
    const { audio, ctx, notes } = setup();
    audio.unlock();
    ctx.createBufferSource = () => {
      throw new Error('no voices left');
    };
    expect(() => audio.play('bark')).not.toThrow();
    expect(notes).toContain('A sound could not play.');
  });

  it('stays quiet where Web Audio is missing, without asking again on every tap', () => {
    const { audio, platform, element } = setup();
    platform.createContext = () => {
      platform.contexts++;
      return null as unknown as AudioContext;
    };
    audio.startMusic(at(8));
    audio.unlock();
    audio.unlock();
    audio.play('bark');
    expect(platform.contexts).toBe(1);
    expect(element.plays).toEqual([]);
  });
});
