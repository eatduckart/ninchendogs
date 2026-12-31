// @vitest-environment happy-dom
import { signal } from '@preact/signals';
import { act } from 'preact/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, type Settings } from '../config/settings';
import type { GameView, ViewProbe } from '../engine/types';
import type { DogState, World } from '../sim/types';
import { allWants } from './cheats';
import { closeDevTools, openDevTools } from './index';
import { takeSnapshot } from './snapshot';
import type { AccountDevHooks, DevHooks } from './types';

vi.mock('../pwa', async () => {
  const { signal: makeSignal } = await import('@preact/signals');
  return {
    serviceWorkerInfo: vi.fn(async () => ({ state: 'activated', scope: '/' })),
    clearCaches: vi.fn(async () => undefined),
    updateReady: makeSignal(false),
  };
});

const dog: DogState = {
  id: 'dog-a', pos: { x: 0.1, z: 0.2 }, heading: 0.5, speed: 0, action: 'sit', actionStartedAt: 3, posturePhase: 'hold',
  posture: 'sit', mood: 'content', wants: allWants(0), attentive: 0, lookAt: { toy: 'ball' }, holding: null, petting: null, rng: 1,
};

const world: World = {
  t: 12.5,
  tick: 750,
  dogs: { 'dog-a': dog },
  order: ['dog-a'],
  bowls: { food: null, foodLeft: 0, water: 1 },
  toys: { ball: { pos: { x: 0.4, z: 0.9 }, heldBy: null, inFlight: { from: { x: 0, z: 2 }, to: { x: 0.4, z: 0.9 }, startedAt: 12, duration: 0.8, height: 0.5, arc: 0.3 } } },
  events: [],
};

const probe: ViewProbe = {
  simTime: 12.49,
  dogs: [{
    dog: 'dog-a',
    shown: { action: 'sit', phase: 'hold', labPreview: null, labMood: null },
    clips: [{ clip: 'sit_hold', time: 1.2, weight: 1, loop: true, rate: 1 }],
    mixTarget: 'sit_hold',
    root: { x: 0.1, y: 0, z: 0.2, yaw: 0.5 },
    eyeHeight: 0.3,
    gaze: { target: { x: 0.3, y: 0.1, z: 0.8 }, yaw: 0.2, pitch: -0.05, lift: 0, aimHeading: 0.4, sinceTurn: 0.6, face: { x: 0, y: 0, z: 1 }, headAt: { x: 0.1, y: 0.3, z: 0.2 } },
    morphs: { blink: 0 },
    blink: null,
    eyesOpen: { seconds: 1.2, most: 6.6, unsettled: false },
    mood: { lidClose: 0 },
    eyeBones: [],
    grip: null,
  }],
  toys: { ball: { x: 0.3, y: 0.2, z: 1.1 } },
};

const account = {
  info: () => ({ status: 'guest', label: null, uid: null, providers: [], host: 'preview', authDomain: '', flow: 'popup', forcedFlow: null, emulators: false, cloudSlot: 'preview', sync: 'idle', last: null }),
  syncNow: () => undefined,
  setForcedFlow: () => undefined,
} as unknown as AccountDevHooks;

/** Hooks that record any call that could change play. */
function fakeHooks() {
  const changes: string[] = [];
  const view = { debug: { probe: () => probe } } as unknown as GameView;
  const hooks: DevHooks = {
    world: () => world,
    packs: () => [],
    view: () => view,
    mind: () => ({ routine: { kind: 'toy', stage: 'chase', until: 20 }, moodHold: null, glance: null, body: null }),
    patchDog: () => changes.push('patchDog'),
    setTimeScale: () => changes.push('setTimeScale'),
    skipSeconds: () => changes.push('skipSeconds'),
    enterSandbox: () => changes.push('enterSandbox'),
    inSandbox: () => false,
    saveJson: () => '{}',
    sandboxWallet: () => null,
    tryWalletMeal: () => { changes.push('sample meal'); return true; },
    saveKept: async () => true,
    saveWaits: () => null,
    playsChoices: () => true,
    canTryPieces: () => false,
    tryPieces: () => { changes.push('sample pieces'); return true; },
    resetSandbox: () => changes.push('resetSandbox'),
  };
  return { hooks, changes };
}

afterEach(() => {
  closeDevTools();
});

describe('the motion-audit readout', () => {
  it('is absent without dev mode', async () => {
    expect(window.ninchendogsDev).toBeUndefined();
    const { hooks } = fakeHooks();
    await act(() => openDevTools({ hooks, settings: signal<Settings>({ ...DEFAULT_SETTINGS, devMode: false }), version: 'test', account }));
    expect(window.ninchendogsDev).toBeUndefined();
  });

  it('appears with dev mode and goes away when dev mode turns off', async () => {
    const settings = signal<Settings>({ ...DEFAULT_SETTINGS, devMode: true });
    const { hooks } = fakeHooks();
    await act(() => openDevTools({ hooks, settings, version: 'test', account }));
    expect(typeof window.ninchendogsDev?.snapshot).toBe('function');
    await act(() => {
      settings.value = { ...settings.value, devMode: false };
    });
    expect(window.ninchendogsDev).toBeUndefined();
  });

  it('nothing outside the dev tools offers it', () => {
    const sources = import.meta.glob<string>(['../**/*.{ts,tsx}', '!../dev/**', '!../**/*.test.{ts,tsx}'], { query: '?raw', import: 'default', eager: true });
    const name = ['ninchendogs', 'Dev'].join('');
    expect(Object.keys(sources).length).toBeGreaterThan(50);
    expect(Object.entries(sources).filter(([, text]) => text.includes(name)).map(([file]) => file)).toEqual([]);
  });

  it('reads the sim, the brain and the drawn view as plain data, and changes nothing', () => {
    const { hooks, changes } = fakeHooks();
    const snap = takeSnapshot(hooks);
    expect(changes).toEqual([]);
    expect(snap.simTime).toBe(12.5);
    expect(snap.tick).toBe(750);
    expect(snap.drawnSimTime).toBe(12.49);
    expect(snap.dogs).toHaveLength(1);
    const [first] = snap.dogs;
    expect(first).toMatchObject({ id: 'dog-a', action: 'sit', posture: 'sit', lookAt: { toy: 'ball' }, mind: { routine: { kind: 'toy', stage: 'chase' } } });
    expect(first.drawn?.clips[0]).toEqual({ clip: 'sit_hold', time: 1.2, weight: 1, loop: true, rate: 1 });
    expect(first.drawn?.gaze.yaw).toBe(0.2);
    expect(snap.toys).toEqual([expect.objectContaining({ id: 'ball', state: 'flight', drawn: { x: 0.3, y: 0.2, z: 1.1 } })]);
    // A copy: editing it never reaches the world.
    (snap.dogs[0].pos as { x: number }).x = 9;
    expect(dog.pos.x).toBe(0.1);
    expect(JSON.parse(JSON.stringify(snap))).toEqual(snap);
  });

  it('still reads the sim while the home loads (no view yet)', () => {
    const { hooks } = fakeHooks();
    hooks.view = () => null;
    const snap = takeSnapshot(hooks);
    expect(snap.drawnSimTime).toBeNull();
    expect(snap.dogs[0].drawn).toBeNull();
    expect(snap.toys[0].drawn).toBeNull();
  });
});
