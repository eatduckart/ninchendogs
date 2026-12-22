// @vitest-environment happy-dom
/**
 * How long getting ready may take: the limit counts only silence, so a slow connection that is
 * still moving goes on loading, up to an overall cap. Babylon, the home scene, the dog actors and
 * the downloads are stand-ins; the clock is a test clock.
 */
import { Observable } from '@babylonjs/core/Misc/observable';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakePack } from '../sim/testing';
import type { GameViewOptions } from './types';

vi.mock('@babylonjs/core/Engines/engine', () => ({
  Engine: class {
    readonly webGLVersion = 2;
    readonly onContextLostObservable = new Observable<unknown>();
    readonly onContextRestoredObservable = new Observable<unknown>();
    setHardwareScalingLevel(): void {}
    resize(): void {}
    getRenderWidth(): number {
      return 390;
    }
    getRenderHeight(): number {
      return 844;
    }
    dispose(): void {}
  },
}));
/** When false, the shaders never finish, so only the time limit can end the load. */
const shaders = vi.hoisted(() => ({ ready: true }));
vi.mock('@babylonjs/core/scene', () => ({
  Scene: class {
    detachControl(): void {}
    executeWhenReady(callback: () => void): void {
      if (shaders.ready) callback();
    }
    dispose(): void {}
  },
}));
vi.mock('../scenes/home/homeScene', () => ({
  createHomeScene: () => ({
    lighting: { addBlob: () => undefined }, fit: () => undefined, furnish: async () => undefined,
  }),
}));
vi.mock('./stats', () => ({ createStatsProbe: () => ({ read: () => ({}), dispose: () => undefined }) }));
vi.mock('./dogActor', () => ({
  createDogActor: async (_scene: unknown, pack: { id: string }) => ({ id: pack.id, root: {}, dispose: () => undefined }),
}));
vi.mock('./loaders', () => ({ stageModelDecoder: async () => async () => undefined }));

interface Download {
  arrive(loaded: number, total: number): void;
  finish(): void;
}
const downloads: Download[] = [];
vi.mock('./loadModel', () => ({
  fetchModelBytes: (_url: string, { signal, onBytes }: { signal: AbortSignal; onBytes: Download['arrive'] }) =>
    new Promise<Uint8Array>((resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      downloads.push({ arrive: onBytes, finish: () => resolve(new Uint8Array(16)) });
    }),
}));

const { createGameView } = await import('./gameView');
const PACKS = [fakePack('dog-a'), fakePack('dog-b')];

/** Starts getting ready, and keeps the way it ended ('ready', or the error's kind) once it has. */
async function begin(options: Partial<GameViewOptions> = {}): Promise<{ outcome: string | null }> {
  const state: { outcome: string | null } = { outcome: null };
  createGameView(document.createElement('canvas'), PACKS, { quality: 'balanced', reducedMotion: false, ...options }).then(
    (view) => {
      state.outcome = 'ready';
      view.dispose();
    },
    (error: { kind: string }) => {
      state.outcome = error.kind;
    },
  );
  await vi.advanceTimersByTimeAsync(0);
  expect(downloads).toHaveLength(PACKS.length + 1);
  return state;
}

/** A little of the first model arrives every `everyS` seconds, for `seconds`. */
async function trickle(seconds: number, everyS: number): Promise<void> {
  for (let t = everyS; t <= seconds; t += everyS) {
    await vi.advanceTimersByTimeAsync(everyS * 1000);
    downloads[0].arrive(t, 1000);
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  downloads.length = 0;
  shaders.ready = true;
});
afterEach(() => {
  expect(vi.getTimerCount()).toBe(0);
  vi.useRealTimers();
});

describe('how long getting ready may take', () => {
  it('goes on past 30 seconds while the models are still arriving', async () => {
    const load = await begin();
    await trickle(100, 20);
    expect(load.outcome).toBeNull();
    for (const download of downloads) download.finish();
    await vi.advanceTimersByTimeAsync(0);
    expect(load.outcome).toBe('ready');
  });

  it('ends 30 seconds after the newest bytes when nothing more arrives', async () => {
    const load = await begin();
    await trickle(5, 5);
    await vi.advanceTimersByTimeAsync(29_999);
    expect(load.outcome).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(load.outcome).toBe('timeout');
  });

  it('ends after 30 seconds when nothing arrives at all', async () => {
    const load = await begin();
    await vi.advanceTimersByTimeAsync(29_999);
    expect(load.outcome).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(load.outcome).toBe('timeout');
  });

  it('ends after three minutes even while bytes still arrive', async () => {
    const load = await begin();
    await trickle(170, 10);
    expect(load.outcome).toBeNull();
    await vi.advanceTimersByTimeAsync(9_999);
    expect(load.outcome).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(load.outcome).toBe('timeout');
  });

  it('gives the room 30 seconds to be prepared after the downloads', async () => {
    shaders.ready = false;
    const load = await begin();
    await trickle(20, 10);
    for (const download of downloads) download.finish();
    await vi.advanceTimersByTimeAsync(29_999);
    expect(load.outcome).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(load.outcome).toBe('timeout');
  });

  it('keeps a longer limit when a caller asks for one', async () => {
    const load = await begin({ timeoutMs: 240_000 });
    await vi.advanceTimersByTimeAsync(239_999);
    expect(load.outcome).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(load.outcome).toBe('timeout');
  });
});
