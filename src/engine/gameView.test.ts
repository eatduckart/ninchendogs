// @vitest-environment happy-dom
/**
 * Getting the view ready when the GPU context goes away part way (a phone short of memory, or
 * the app sent to the background during the first download). Babylon, the home scene and the
 * dog actors are stand-ins here: what is checked is that loading gives up at once with a
 * 'context-lost' error (the shell then shows its calm retry on a fresh canvas), never a home that
 * names dogs it cannot draw.
 */
import { Observable } from '@babylonjs/core/Misc/observable';
import { beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest';
import type { DogId } from '../dogs/types';
import type { HomeFrame } from '../scenes/home/homeScene';
import { HOME } from '../scenes/home/layout';
import { headReach } from '../sim/footprint';
import { fakePack } from '../sim/testing';
import type { World } from '../sim/types';
import { GameViewError } from './errors';

const engines: FakeEngine[] = [];
/** The home scene stand-in's camera calls, and whether it reports the toss view ready. */
const homeCamera = vi.hoisted(() => ({ frames: [] as unknown[][], ready: false, closeDone: true, update: vi.fn() }));
let sceneReady: (() => void) | null = null;

class FakeEngine {
  readonly webGLVersion = 2;
  readonly onContextLostObservable = new Observable<unknown>();
  readonly onContextRestoredObservable = new Observable<unknown>();
  lost = false;
  readonly _gl = { isContextLost: () => this.lost };
  constructor() {
    engines.push(this);
  }
  setHardwareScalingLevel(): void {}
  resize(): void {}
  getRenderWidth(): number {
    return 390;
  }
  getRenderHeight(): number {
    return 844;
  }
  beginFrame(): void {}
  endFrame(): void {}
  readonly dispose = vi.fn();
  /** What the browser does when the context goes away. */
  loseContext(): void {
    this.lost = true;
    this.onContextLostObservable.notifyObservers(null);
  }
}

vi.mock('@babylonjs/core/Engines/engine', () => ({ Engine: FakeEngine }));
vi.mock('@babylonjs/core/scene', () => ({
  Scene: class {
    useRightHandedSystem = false;
    detachControl(): void {}
    executeWhenReady(callback: () => void): void {
      sceneReady = callback;
    }
    render(): void {}
    dispose(): void {}
  },
}));
vi.mock('../scenes/home/homeScene', () => ({
  createHomeScene: vi.fn(() => ({
    lighting: { add: () => undefined, remove: () => undefined, addBlob: () => undefined },
    camera: { position: { clone: () => ({}) }, fov: 1 },
    fit: () => undefined,
    frameCamera: (...args: unknown[]) => {
      homeCamera.frames.push(args);
    },
    tossViewReady: () => homeCamera.ready,
    closeViewDone: () => homeCamera.closeDone,
    furnish: async () => undefined,
    update: homeCamera.update,
    setQuality: () => undefined,
    pick: () => null,
  })),
}));
vi.mock('./stats', () => ({ createStatsProbe: () => ({ read: () => ({}), dispose: () => undefined }) }));
vi.mock('./dogActor', () => ({
  createDogActor: vi.fn(async (_scene: unknown, pack: { id: string }) => ({
    id: pack.id, root: {}, grip: null, meshes: [], get eyeHeight() { return null; }, update: () => undefined, hide: () => undefined,
    hit: () => null, wear: () => undefined, setOutline: () => undefined, debug: { face: vi.fn() }, dispose: () => undefined,
  })),
}));
/** Downloads that only end when told to, or when loading is called off. */
const downloads: (() => void)[] = [];
const finishDownloads = (): void => {
  for (const finish of downloads.splice(0)) finish();
};
/** When set, the sofa's download answers with this error as soon as it finishes. */
let sofaAnswer: Error | null = null;
const startDecoder = vi.hoisted(() => vi.fn(async (): Promise<void> => undefined));
vi.mock('./loaders', () => ({
  stageModelDecoder: vi.fn(async () => startDecoder),
}));
vi.mock('./loadModel', () => ({
  fetchModelBytes: vi.fn((url: string, { signal }: { signal: AbortSignal }) => new Promise<Uint8Array>((resolve, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    downloads.push(() => (url.includes('props/sofa') && sofaAnswer ? reject(sofaAnswer) : resolve(new Uint8Array(16))));
  })),
}));

const { createGameView } = await import('./gameView');
const taller = fakePack('dog-b');
const PACKS = [fakePack('dog-a'), { ...taller, model: { ...taller.model, heightM: 0.52 } }];
/** Every dog's model, and the sofa's. */
const MODELS = PACKS.length + 1;
const options = { quality: 'balanced' as const, reducedMotion: false, timeoutMs: 30_000 };

beforeEach(() => {
  homeCamera.frames.length = 0;
  homeCamera.update.mockClear();
  homeCamera.ready = false;
  homeCamera.closeDone = true;
  engines.length = 0;
  sceneReady = null;
  downloads.length = 0;
  sofaAnswer = null;
  startDecoder.mockClear();
});

it.each([undefined, 'today'] as const)('keeps the whole room and close-up draw unchanged with the room wag at %s', async mode => {
  const { createDogActor } = await import('./dogActor');
  const { createWorld } = await import('../sim/world');
  const { fakeContext } = await import('../sim/testing');
  const ready = createGameView(document.createElement('canvas'), PACKS, {
    ...options, features: { 'home.closeUp': 'close-up', ...mode && { 'home.roomWag': mode } },
  });
  await vi.waitFor(() => expect(downloads).toHaveLength(MODELS));
  finishDownloads();
  await vi.waitFor(() => expect(sceneReady).not.toBeNull());
  sceneReady?.();
  const view = await ready;
  expectTypeOf<Parameters<typeof view.render>[5]>().toEqualTypeOf<ReadonlyMap<DogId, number> | null | undefined>();
  const clock = vi.spyOn(performance, 'now').mockReturnValue(performance.now());
  try {
    const roster = PACKS.map(pack => pack.id);
    const world = createWorld(fakeContext(PACKS), { seed: 1, roster });
    const updates = await Promise.all(vi.mocked(createDogActor).mock.results.slice(-PACKS.length).map(async result => {
      if (result.type !== 'return') throw new Error('Waiting for the placed actor');
      return vi.spyOn(await result.value, 'update');
    }));
    const draw = () => {
      const { gripOf, ...room } = homeCamera.update.mock.lastCall?.[0] as HomeFrame;
      const actors = updates.map(update => update.mock.lastCall?.[0]);
      for (const actor of actors) expect(actor).not.toHaveProperty('roomLiftMs');
      return { camera: homeCamera.frames.at(-1), actors, room, grips: roster.map(gripOf) };
    };
    const both = new Map(roster.map((id, i) => [id, 1200 + 300 * i]));
    // Settle the first draw's elapsed time so the whole frame can be compared.
    view.render(world, world, 1);
    for (const subject of [null, roster[1]]) {
      const stroke = subject ? { source: 'pointer' as const, strokeSpeed: 45 } : null;
      if (subject) view.render(world, world, 1, subject, stroke);
      else view.render(world, world, 1);
      const before = draw();
      expect(before.actors.map(frame => frame?.state.id)).toEqual(roster);
      // Said of both dogs while the camera is close to one, and of neither in the room (dogActor keeps a begun wag by it).
      expect(before.actors.map(frame => frame?.near)).toEqual(roster.map(id => subject ? id === subject : undefined));
      for (const lifts of [undefined, null, new Map<DogId, number>(), both]) {
        const count = homeCamera.frames.length;
        view.render(world, world, 1, subject, stroke, lifts);
        expect(homeCamera.frames).toHaveLength(count + 1);
        expect(homeCamera.update).toHaveBeenCalledTimes(count + 1);
        for (const update of updates) expect(update).toHaveBeenCalledTimes(count + 1);
        expect(draw()).toEqual(before);
      }
    }
    expect([...both]).toEqual([[roster[0], 1200], [roster[1], 1500]]);
  } finally {
    clock.mockRestore();
    view.dispose();
  }
});

it('gives each actor just its own finite positive lift on this room draw, never in a close-up', async () => {
  const { createDogActor } = await import('./dogActor');
  const { createWorld } = await import('../sim/world');
  const { fakeContext } = await import('../sim/testing');
  const ready = createGameView(document.createElement('canvas'), PACKS, {
    ...options, features: { 'home.closeUp': 'close-up', 'home.roomWag': 'wag' },
  });
  await vi.waitFor(() => expect(downloads).toHaveLength(MODELS));
  finishDownloads();
  await vi.waitFor(() => expect(sceneReady).not.toBeNull());
  sceneReady?.();
  const view = await ready;
  const clock = vi.spyOn(performance, 'now');
  try {
    const roster = PACKS.map(pack => pack.id);
    const [a, b] = roster;
    const updates = await Promise.all(vi.mocked(createDogActor).mock.results.slice(-PACKS.length).map(async result => {
      if (result.type !== 'return') throw new Error('Waiting for the placed actor');
      return vi.spyOn(await result.value, 'update');
    }));
    let world = createWorld(fakeContext(PACKS), { seed: 1, roster });
    let now = performance.now();
    view.render(world, world, 1);
    const draw = (lifts?: ReadonlyMap<DogId, number> | null, closeUp: DogId | null = null) => {
      clock.mockReturnValue(now += 20);
      const next = { ...world, t: world.t + 0.02 };
      view.render(world, next, 1, closeUp, null, lifts);
      world = next;
      return updates.map(update => {
        const frame = update.mock.lastCall![0];
        expect(frame.simDt).toBeCloseTo(0.02);
        return frame.roomLiftMs;
      });
    };
    const both = new Map([[a, 1200], [b, 1560], ['visitor', 1900]]);
    expect(draw(both)).toEqual([1200, 1560]);
    expect(draw()).toEqual([null, null]);
    for (const ms of [0, -1, NaN, Infinity, -Infinity]) {
      expect(draw(new Map([[a, ms], [b, 1234], ['visitor', 1200]]))).toEqual([null, 1234]);
    }
    for (const empty of [null, new Map<DogId, number>(), new Map([['visitor', 1500]])]) {
      expect(draw(empty)).toEqual([null, null]);
    }
    expect(draw(both, b)).toEqual([undefined, undefined]);
    expect(draw()).toEqual([null, null]);
    expect([...both]).toEqual([[a, 1200], [b, 1560], ['visitor', 1900]]);
    // The same view can begin a fresh world with a smaller roster.
    const nextHome = createWorld(fakeContext(PACKS), { seed: 2, roster: [a] });
    view.render(nextHome, nextHome, 1, null, null, both);
    expect(updates[0].mock.lastCall![0]).not.toHaveProperty('roomLiftMs');
  } finally {
    clock.mockRestore();
    view.dispose();
  }
});

describe('gaze targeting with measured eye height', () => {
  it('refines the toy aim after placement and keeps the forward aim steady while rising and walking', async () => {
    const { createDogActor } = await import('./dogActor');
    const { createWorld } = await import('../sim/world');
    const { fakeContext } = await import('../sim/testing');
    const ready = createGameView(document.createElement('canvas'), PACKS, options);
    await vi.waitFor(() => expect(downloads).toHaveLength(MODELS));
    finishDownloads();
    await vi.waitFor(() => expect(sceneReady).not.toBeNull());
    sceneReady?.();
    const view = await ready;
    try {
      const selected = PACKS[1];
      const { calls, results } = vi.mocked(createDogActor).mock;
      const result = results[calls.findLastIndex(([, pack]) => pack.id === selected.id)];
      if (result?.type !== 'return') throw new Error('Waiting for the placed actor');
      const actor = await result.value;
      const update = vi.spyOn(actor, 'update');
      const eye = vi.spyOn(actor, 'eyeHeight', 'get');
      const world = createWorld(fakeContext(PACKS), { seed: 1, roster: PACKS.map((p) => p.id) });
      const resting = {
        ...world.dogs[actor.id], posture: 'lie' as const, posturePhase: 'hold' as const,
        action: 'lie' as const, lookAt: { toy: 'ball' as const }, pos: { x: 0, z: 0 },
      };
      const frame = {
        ...world, dogs: { ...world.dogs, [actor.id]: resting },
        toys: { ball: { pos: { x: 0, z: 0.55 }, heldBy: null, inFlight: null } },
      };
      view.render(frame, frame, 1);
      expect(update.mock.calls.at(-1)?.[0].lookTarget?.y).toBeCloseTo(0.2);
      eye.mockReturnValue(0.18);
      view.render(frame, frame, 1);
      expect(update.mock.calls.at(-1)?.[0].lookTarget?.y).toBeCloseTo(0.18);

      // On its way, the forward target stays at the standing estimate as the clip moves.
      const standingEye = 0.85 * selected.model.heightM;
      for (const move of [
        { action: 'sit', posture: 'sit', posturePhase: 'exit', speed: 0 },
        { action: 'walk', posture: 'stand', posturePhase: null, speed: 0.4 },
      ] as const) {
        const moving = { ...resting, ...move, lookAt: null };
        const next = { ...frame, dogs: { ...frame.dogs, [actor.id]: moving } };
        view.render(next, next, 1);
        expect(update.mock.calls.at(-1)?.[0].lookTarget?.y).toBeCloseTo(standingEye);
      }
    } finally {
      view.dispose();
    }
  });
});

describe('a dog that goes to and fro from step to step', () => {
  it('is drawn still beside one that turns, which is drawn as ever', async () => {
    const { createDogActor } = await import('./dogActor');
    const { createWorld } = await import('../sim/world');
    const { fakeContext } = await import('../sim/testing');
    const ready = createGameView(document.createElement('canvas'), PACKS, options);
    await vi.waitFor(() => expect(downloads).toHaveLength(MODELS));
    finishDownloads();
    await vi.waitFor(() => expect(sceneReady).not.toBeNull());
    sceneReady?.();
    const view = await ready;
    try {
      const { calls, results } = vi.mocked(createDogActor).mock;
      const drawnOf = async (id: string) => {
        const result = results[calls.findLastIndex(([, pack]) => pack.id === id)];
        if (result?.type !== 'return') throw new Error('Waiting for the placed actor');
        return vi.spyOn(await result.value, 'update');
      };
      const [swaying, turning] = [await drawnOf(PACKS[0].id), await drawnOf(PACKS[1].id)];
      const world = createWorld(fakeContext(PACKS), { seed: 1, roster: PACKS.map((p) => p.id) });
      const at = (i: number): World => ({
        ...world, t: i / 60, dogs: {
          [PACKS[0].id]: { ...world.dogs[PACKS[0].id], heading: (i % 2) * 0.075, pos: { x: (i % 2) * 0.0025, z: 0.4 } },
          [PACKS[1].id]: { ...world.dogs[PACKS[1].id], heading: i * 0.02, pos: { x: 0.5, z: 0 } },
        },
      });
      for (let i = 1; i <= 30; i++) view.render(at(i - 1), at(i), 0.9);
      const last = (spy: typeof swaying) => spy.mock.calls.slice(-10).map(([frame]) => frame.pose);
      for (const pose of last(swaying)) {
        expect(pose.heading).toBeCloseTo(0.0375, 9);
        expect(pose.x).toBeCloseTo(0.00125, 9);
      }
      last(turning).forEach((pose, k) => expect(pose.heading).toBeCloseTo((20 + k + 0.9) * 0.02, 9));
    } finally {
      view.dispose();
    }
  });
});

describe('getting the room ready', () => {
  it('starts scene work only after every model is complete', async () => {
    const { createHomeScene } = await import('../scenes/home/homeScene');
    const { createDogActor } = await import('./dogActor');
    vi.mocked(createHomeScene).mockClear();
    vi.mocked(createDogActor).mockClear();
    const ready = createGameView(document.createElement('canvas'), PACKS, options);
    await vi.waitFor(() => expect(downloads).toHaveLength(MODELS));
    const last = downloads.pop()!;
    finishDownloads();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(createHomeScene).not.toHaveBeenCalled();
    expect(createDogActor).not.toHaveBeenCalled();
    expect(startDecoder).not.toHaveBeenCalled();
    last();
    await vi.waitFor(() => expect(sceneReady).not.toBeNull());
    sceneReady?.();
    const view = await ready;
    expect(createHomeScene).toHaveBeenCalledTimes(1);
    expect(vi.mocked(createHomeScene).mock.calls[0]?.[1]).toBe(HOME);
    expect(createDogActor).toHaveBeenCalledTimes(PACKS.length);
    expect(startDecoder).toHaveBeenCalledTimes(1);
    expect(startDecoder).toHaveBeenCalledBefore(vi.mocked(createHomeScene));
    view.dispose();
  });

  it('keeps the scene closed when cancellation arrives as the decoder becomes ready', async () => {
    const { createHomeScene } = await import('../scenes/home/homeScene');
    vi.mocked(createHomeScene).mockClear();
    const controller = new AbortController();
    startDecoder.mockImplementationOnce(async () => controller.abort());
    const ready = createGameView(document.createElement('canvas'), PACKS, { ...options, signal: controller.signal });
    await vi.waitFor(() => expect(downloads).toHaveLength(MODELS));
    finishDownloads();
    await expect(ready).rejects.toMatchObject({ kind: 'aborted' });
    expect(createHomeScene).not.toHaveBeenCalled();
    expect(engines[0].dispose).toHaveBeenCalledTimes(1);
  });

  it('waits for the sofa too, and shows the calm retry rather than a room without it', async () => {
    const { createHomeScene } = await import('../scenes/home/homeScene');
    vi.mocked(createHomeScene).mockClear();
    sofaAnswer = new GameViewError('load-failed', 'The sofa is not ready yet.');
    const ready = createGameView(document.createElement('canvas'), PACKS, options);
    await vi.waitFor(() => expect(downloads).toHaveLength(MODELS));
    finishDownloads();
    await expect(ready).rejects.toMatchObject({ name: 'GameViewError', kind: 'load-failed' });
    expect(createHomeScene).not.toHaveBeenCalled();
    expect(engines[0].dispose).toHaveBeenCalledTimes(1);
    expect(startDecoder).not.toHaveBeenCalled();
  });
});

it('gives up in time when the close view\'s own file never arrives, so the calm retry can show', async () => {
  vi.doMock('../scenes/home/closeUp', () => new Promise(() => undefined));
  try {
    const loading = createGameView(document.createElement('canvas'), PACKS, { ...options, timeoutMs: 200, features: { 'home.closeUp': 'close-up' } });
    await vi.waitFor(() => expect(downloads).toHaveLength(MODELS));
    finishDownloads();
    const answer = await Promise.race([loading.catch((error: unknown) => error), new Promise((done) => { setTimeout(done, 3_000, 'still getting ready'); })]);
    expect(answer).toMatchObject({ name: 'GameViewError', kind: 'timeout' });
    expect(engines[0].dispose).toHaveBeenCalledTimes(1);
  } finally {
    vi.doUnmock('../scenes/home/closeUp');
  }
});

describe('getting ready when the GPU context goes away', () => {
  it('gives up at once while the models download, rather than waiting for the timeout', async () => {
    const ready = createGameView(document.createElement('canvas'), PACKS, options);
    await vi.waitFor(() => expect(downloads).toHaveLength(MODELS));
    engines[0].loseContext();
    await expect(ready).rejects.toMatchObject({ name: 'GameViewError', kind: 'context-lost' });
  });

  it('gives up when the context went away just as the scene became ready', async () => {
    const ready = createGameView(document.createElement('canvas'), PACKS, options);
    await vi.waitFor(() => expect(downloads).toHaveLength(MODELS));
    finishDownloads();
    await vi.waitFor(() => expect(sceneReady).not.toBeNull());
    engines[0].lost = true;
    sceneReady?.();
    const error = await ready.catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(GameViewError);
    expect((error as GameViewError).kind).toBe('context-lost');
  });

  it('is ready when the context stays', async () => {
    const ready = createGameView(document.createElement('canvas'), PACKS, options);
    await vi.waitFor(() => expect(downloads).toHaveLength(MODELS));
    finishDownloads();
    await vi.waitFor(() => expect(sceneReady).not.toBeNull());
    sceneReady?.();
    const view = await ready;
    expect(typeof view.render).toBe('function');
    view.dispose();
  });
});

describe('the camera for a toss (gate G2 home.tossView)', () => {
  /** A world with no dogs and the given toys: enough for the camera's toss flags. */
  const worldWith = (toys: World['toys']): World => ({ t: 1, dogs: {}, toys } as unknown as World);
  const flagsOfLastFrame = (): unknown => homeCamera.frames.at(-1)?.[3];

  it('forwards the view options and the current camera subject to the scene', async () => {
    const { createHomeScene } = await import('../scenes/home/homeScene');
    const { createWorld } = await import('../sim/world');
    const { fakeContext } = await import('../sim/testing');
    const features = { 'home.closeUp': 'close-up', 'home.outside': 'courtyard' } as const;
    const layout = { ...HOME, perches: [] };
    const lightingTime = () => new Date(2026, 11, 21, 23);
    const toyInHand = () => false;
    const canvas = document.createElement('canvas');
    vi.spyOn(canvas, 'getBoundingClientRect').mockImplementation(() => new DOMRect(0, 0, 390, 844));
    const ready = createGameView(canvas, PACKS, { ...options, features, layout, lightingTime, toyInHand });
    await vi.waitFor(() => expect(downloads).toHaveLength(MODELS));
    finishDownloads();
    await vi.waitFor(() => expect(sceneReady).not.toBeNull());
    sceneReady?.();
    const view = await ready;
    try {
      expect(vi.mocked(createHomeScene).mock.calls.at(-1)?.[1]).toBe(layout);
      expect(vi.mocked(createHomeScene).mock.calls.at(-1)?.[3]).toBe(features);
      expect(vi.mocked(createHomeScene).mock.calls.at(-1)?.[4]).toBe(lightingTime);
      const world = createWorld({ ...fakeContext(PACKS), layout }, { seed: 1, roster: PACKS.map((p) => p.id) });
      view.setHudInsets?.({ topPx: 24, bottomPx: 88 });
      view.render(world, world, 1, PACKS[1].id);
      expect(homeCamera.update.mock.calls.at(-1)?.[0].toyInHand).toBe(toyInHand);
      const frame = homeCamera.frames.at(-1);
      expect(frame?.[0]).toMatchObject(PACKS.map((p) => ({
        id: p.id, height: p.model.heightM, ...world.dogs[p.id].pos,
        heading: world.dogs[p.id].heading, reach: headReach(p),
      })));
      expect(frame?.[4]).toEqual({ topPx: 24, bottomPx: 88, heightPx: 844 });
      expect(frame?.[5]).toBe(PACKS[1].id);
      view.render(world, world, 1);
      expect(homeCamera.frames.at(-1)?.[5]).toBeNull();

      // Stroke details leave the subject and camera choices alone. Only the elapsed time varies.
      const subject = PACKS[1].id;
      view.render(world, world, 1, subject);
      const framing = homeCamera.frames.at(-1)?.slice(2);
      for (const stroke of [{ source: 'pointer', strokeSpeed: 45 }, { source: 'key', strokeSpeed: 120 }, null] as const) {
        view.render(world, world, 1, subject, stroke);
        expect(homeCamera.frames.at(-1)?.slice(2)).toEqual(framing);
      }

      // The supplied floor is level even where the authored plan has a seat.
      const { createDogActor } = await import('./dogActor');
      const { calls, results } = vi.mocked(createDogActor).mock;
      const result = results[calls.findLastIndex(([, pack]) => pack.id === subject)];
      if (result?.type !== 'return') throw new Error('Waiting for the placed actor');
      const actor = await result.value;
      const update = vi.spyOn(actor, 'update');
      const { Vector3 } = await import('@babylonjs/core/Maths/math.vector');
      const headAt = new Vector3(0.371, 0.527, 0.4);
      const face = vi.mocked(actor.debug.face).mockClear().mockReturnValue({ headAt, face: Vector3.Forward() });
      const { x, z } = HOME.spots.sofa;
      const seated = {
        ...world,
        dogs: { ...world.dogs, [subject]: { ...world.dogs[subject], pos: { x, z }, lookAt: { toy: 'ball' as const } } },
        toys: { ball: { pos: { x, z: -0.3 }, heldBy: null, inFlight: null } },
      };
      view.render(seated, seated, 1, subject);
      const placed = update.mock.calls.at(-1)?.[0];
      expect(placed?.elevation).toBe(0);
      expect(placed?.lookTarget?.y).toBeCloseTo(0.2);
      expect(homeCamera.frames.at(-1)?.[0]).toContainEqual(expect.objectContaining({ x, z, y: 0 }));
      expect(homeCamera.update).toHaveBeenLastCalledWith(expect.objectContaining({ closeHead: headAt }));
      expect(face.mock.invocationCallOrder.at(-1)).toBeGreaterThan(update.mock.invocationCallOrder.at(-1)!);
      view.render(world, world, 1);
      expect(face).toHaveBeenCalledTimes(1);
      expect(homeCamera.update.mock.calls.at(-1)?.[0].closeHead).toBeUndefined();
    } finally {
      view.dispose();
    }
  });

  it('eases out to the whole floor while the room is arranged (G15), with no toss about', async () => {
    const ready = createGameView(document.createElement('canvas'), PACKS, options);
    await vi.waitFor(() => expect(downloads).toHaveLength(MODELS));
    finishDownloads();
    await vi.waitFor(() => expect(sceneReady).not.toBeNull());
    sceneReady?.();
    const view = await ready, calm = worldWith({});
    view.askTossView('widen');
    for (let i = 0; i < 3; i++) {
      view.render(calm, calm, 1);
      expect(flagsOfLastFrame()).toMatchObject({ hold: false, widen: true });
    }
    view.askTossView('follow');
    view.render(calm, calm, 1);
    expect(flagsOfLastFrame()).toMatchObject({ hold: false, widen: false });
    view.dispose();
  });

  it('says of the last frame drawn whether the close view has gone, also while the room\'s camera is moving', async () => {
    const ready = createGameView(document.createElement('canvas'), PACKS, options);
    await vi.waitFor(() => expect(downloads).toHaveLength(MODELS));
    finishDownloads();
    await vi.waitFor(() => expect(sceneReady).not.toBeNull());
    sceneReady?.();
    const view = await ready, calm = worldWith({});
    expect(view.closeViewDone?.()).toBe(true);
    homeCamera.closeDone = false;
    expect(view.closeViewDone?.()).toBe(true);
    view.render(calm, calm, 1);
    expect(view.closeViewDone?.()).toBe(false);
    homeCamera.closeDone = true;
    expect(view.closeViewDone?.()).toBe(false);
    view.render(calm, calm, 1);
    expect(view.closeViewDone?.()).toBe(true);
    expect(view.tossViewReady()).toBe(false);
  });

  it('passes the shell\'s ask and the toss hold to the home camera every frame, and its readiness back', async () => {
    const canvas = document.createElement('canvas');
    let height = 844;
    vi.spyOn(canvas, 'getBoundingClientRect').mockImplementation(() => new DOMRect(0, 0, 390, height));
    const ready = createGameView(canvas, PACKS, options);
    await vi.waitFor(() => expect(downloads).toHaveLength(MODELS));
    finishDownloads();
    await vi.waitFor(() => expect(sceneReady).not.toBeNull());
    sceneReady?.();
    const view = await ready;
    const calm = worldWith({});
    view.render(calm, calm, 1);
    expect(flagsOfLastFrame()).toEqual({ hold: false, widen: false, still: false });
    view.askTossView('widen');
    view.render(calm, calm, 1);
    expect(flagsOfLastFrame()).toEqual({ hold: false, widen: true, still: false });
    expect(view.tossViewReady()).toBe(false);
    homeCamera.ready = true;
    // A fold refits the camera between draws. Only the next complete draw can confirm its new view.
    view.resize();
    expect(view.tossViewReady()).toBe(false);
    view.render(calm, calm, 1);
    expect(view.tossViewReady()).toBe(true);
    const hud = { topPx: 52, bottomPx: 202 };
    view.setHudInsets?.(hud);
    expect(view.tossViewReady()).toBe(false);
    view.render(calm, calm, 1);
    expect(homeCamera.frames.at(-1)?.[4]).toEqual({ ...hud, heightPx: 844 });
    view.setHudInsets?.({ ...hud });
    expect(view.tossViewReady()).toBe(true);
    height = 780;
    view.resize();
    expect(view.tossViewReady()).toBe(false);
    // A toss waits its turn, then flies: held, whatever is asked.
    const waiting = worldWith({ ball: { pos: { x: 0, z: 0 }, heldBy: null, inFlight: null, asked: { to: { x: 0, z: 0 }, camera: null, tryAt: 1, until: null } } } as unknown as World['toys']);
    view.render(waiting, waiting, 1);
    expect(flagsOfLastFrame()).toEqual({ hold: true, widen: true, still: false });
    expect(homeCamera.frames.at(-1)?.[4]).toEqual({ ...hud, heightPx: 780 });
    expect(view.tossViewReady()).toBe(true);
    view.askTossView('still');
    expect(view.tossViewReady()).toBe(false);
    view.render(waiting, waiting, 1);
    expect(flagsOfLastFrame()).toEqual({ hold: true, widen: false, still: true });
    view.askTossView('follow');
    view.render(calm, calm, 1);
    expect(flagsOfLastFrame()).toEqual({ hold: false, widen: false, still: false });
    view.dispose();
  });
});
