// @vitest-environment happy-dom
/**
 * Getting the home back on screen after the graphics context goes away, and at the right size after
 * a fold while loading. The view is a stand-in; the shell, the simulation and the save are real.
 */
import { signal, type Signal } from '@preact/signals';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../config/settings';
import { useSetDefaults } from '../dev/setFixtures';
import type { DogPack } from '../dogs/types';
import type { GameView, GameViewOptions } from '../engine/types';
import { emptySave } from '../save/schema';
import { openMemoryStore } from '../save/store';
import { fakePack } from '../sim/testing';
import type { HudModel } from '../ui/types';
import { createGame, type Game } from './game';
import { BOOTING_HUD } from './hudModel';
import { createSaveSession, type SaveSession } from './saveSession';

const created: { view: GameView; packs: readonly DogPack[]; contextLost: () => void }[] = [];
/** When set, the next view waits for this before it is ready. */
let holdNext: Promise<void> | null = null;

vi.mock('../engine/gameView', () => ({
  createGameView: vi.fn(async (_canvas: HTMLCanvasElement, packs: readonly DogPack[], options: GameViewOptions) => {
    const hold = holdNext;
    holdNext = null;
    if (hold) await hold;
    const view: GameView = {
      render: vi.fn<GameView['render']>(),
      pick: () => ({ kind: 'none' }),
      setQuality: vi.fn(),
      setReducedMotion: vi.fn(),
      setOutfit: vi.fn(),
      tossCamera: vi.fn(() => ({ aspect: 0.5, zoom: 1, pan: 0, goal: null })),
      askTossView: vi.fn(),
      tossViewReady: vi.fn(() => true),
      closeViewDone: vi.fn(() => true),
      resize: vi.fn(),
      stats: vi.fn(),
      debug: { play: vi.fn(), mood: vi.fn(), resume: vi.fn(), framing: vi.fn(), probe: vi.fn() },
      dispose: vi.fn(),
    };
    created.push({ view, packs, contextLost: () => options.onContextLost?.() });
    return view;
  }),
}));
vi.mock('../input/gestures', () => ({ attachGestures: vi.fn(() => () => undefined) }));

const PACKS = [fakePack('dog-a'), fakePack('dog-b')];
const writer = { device: 'device-a', build: 'build-1', now: () => 1_000 };
const openSession = (): SaveSession => createSaveSession(openMemoryStore(emptySave('device-a', 'build-1', 0), writer), writer);

let hidden = false;
let visibilityListeners: EventListener[] = [];

function setHidden(next: boolean): void {
  hidden = next;
  document.dispatchEvent(new Event('visibilitychange'));
}

interface Harness {
  readonly game: Game;
  readonly hud: Signal<HudModel>;
  readonly fresh: ReturnType<typeof vi.fn>;
}

function start(saves: Promise<SaveSession> = Promise.resolve(openSession())): Harness {
  const hud = signal<HudModel>(BOOTING_HUD);
  const fresh = vi.fn(() => document.createElement('canvas'));
  const canvas = document.createElement('canvas');
  const game = createGame({
    canvas: () => canvas,
    freshCanvas: fresh,
    settings: signal(DEFAULT_SETTINGS),
    hud,
    audio: { unlock: vi.fn(), applySettings: vi.fn(), play: vi.fn(), startMusic: vi.fn(), stopMusic: vi.fn(), suspend: vi.fn(), resume: vi.fn() },
    saves,
    packs: () => PACKS,
    quality: () => 'balanced',
    seed: () => 42,
    random: () => 0.5,
    onReady: vi.fn(),
  });
  game.start();
  return { game, hud, fresh };
}

const phase = (h: Harness, expected: HudModel['phase']): Promise<void> =>
  vi.waitFor(() => expect(h.hud.value.phase).toBe(expected));
/** Long enough for any load the shell began to have finished. */
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 20));

beforeEach(() => {
  // Without arranging the view is made before the save has opened; that order is what these are about.
  useSetDefaults({});
  created.length = 0;
  holdNext = null;
  hidden = false;
  visibilityListeners = [];
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden);
  const add = document.addEventListener.bind(document);
  vi.spyOn(document, 'addEventListener').mockImplementation((type: string, listener: unknown) => {
    if (type === 'visibilitychange') visibilityListeners.push(listener as EventListener);
    add(type, listener as EventListener);
  });
});

afterEach(() => {
  for (const listener of visibilityListeners) document.removeEventListener('visibilitychange', listener);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('a graphics context that goes away while the save opens', () => {
  it('keeps the calm retry on screen, never a home marked ready that cannot draw', async () => {
    let open!: (session: SaveSession) => void;
    const h = start(new Promise((resolve) => { open = resolve; }));
    await vi.waitFor(() => expect(created).toHaveLength(1));
    // Hidden, so the calm retry is all that shows until the player looks again.
    setHidden(true);
    created[0].contextLost();
    open(openSession());
    await settle();
    expect(h.hud.value.phase).toBe('retry');
    expect(created[0].view.dispose).toHaveBeenCalledTimes(1);

    h.game.actions.retryLoad();
    await phase(h, 'ready');
    expect(h.fresh).toHaveBeenCalledTimes(1);
    expect(h.hud.value.dogs.map((dog) => dog.id)).toEqual(['dog-a', 'dog-b']);
  });
});

describe('a fold or a resize while the home loads', () => {
  it('draws the finished home at the size the screen has now', async () => {
    let finish!: () => void;
    holdNext = new Promise((resolve) => { finish = resolve; });
    const h = start();
    h.game.resize();
    finish();
    await phase(h, 'ready');
    expect(created[0].view.resize).toHaveBeenCalledTimes(1);
    h.game.resize();
    expect(created[0].view.resize).toHaveBeenCalledTimes(2);
  });

  it('also covers a change while the save is still opening', async () => {
    let open!: (session: SaveSession) => void;
    const h = start(new Promise((resolve) => { open = resolve; }));
    await vi.waitFor(() => expect(created).toHaveLength(1));
    h.game.resize();
    open(openSession());
    await phase(h, 'ready');
    expect(created[0].view.resize).toHaveBeenCalledTimes(1);
  });
});

describe('one automatic retry after the graphics context goes away', () => {
  let now = 0;
  beforeEach(() => {
    now = 1_000_000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
  });

  it('loads the whole home again by itself, on a fresh canvas', async () => {
    const h = start();
    await phase(h, 'ready');
    created[0].contextLost();
    expect(h.hud.value.phase).toBe('retry');
    await vi.waitFor(() => expect(created).toHaveLength(2));
    await phase(h, 'ready');
    expect(h.fresh).toHaveBeenCalledTimes(1);
    expect(created[0].view.dispose).toHaveBeenCalledTimes(1);
    expect(created[1].packs).toEqual(PACKS);
    expect(h.hud.value.dogs.map((dog) => dog.id)).toEqual(['dog-a', 'dog-b']);
  });

  it('stays with the calm retry the second time within a minute, and helps again after that', async () => {
    const h = start();
    await phase(h, 'ready');
    created[0].contextLost();
    await vi.waitFor(() => expect(created).toHaveLength(2));
    await phase(h, 'ready');

    now += 59_000;
    created[1].contextLost();
    await settle();
    expect(h.hud.value.phase).toBe('retry');
    expect(created).toHaveLength(2);
    // Time alone starts nothing: the player's own Try again does, as ever.
    now += 60_000;
    setHidden(true);
    setHidden(false);
    await settle();
    expect(created).toHaveLength(2);
    h.game.actions.retryLoad();
    await phase(h, 'ready');

    created[2].contextLost();
    await vi.waitFor(() => expect(created).toHaveLength(4));
    await phase(h, 'ready');
  });

  it('helps at most three times while the page stays open, and Try again always works', async () => {
    const h = start();
    await phase(h, 'ready');
    for (let n = 0; n < 3; n++) {
      created[n].contextLost();
      await vi.waitFor(() => expect(created).toHaveLength(n + 2));
      await phase(h, 'ready');
      now += 61_000;
    }
    created[3].contextLost();
    await settle();
    expect(h.hud.value.phase).toBe('retry');
    expect(created).toHaveLength(4);
    h.game.actions.retryLoad();
    await phase(h, 'ready');
  });

  it('waits until the page can be seen, then loads once', async () => {
    const h = start();
    await phase(h, 'ready');
    setHidden(true);
    created[0].contextLost();
    await settle();
    expect(h.hud.value.phase).toBe('retry');
    expect(created).toHaveLength(1);

    setHidden(false);
    await phase(h, 'ready');
    setHidden(true);
    setHidden(false);
    await settle();
    expect(created).toHaveLength(2);
  });

  it('steps aside when the home is already loading again', async () => {
    const h = start();
    await phase(h, 'ready');
    setHidden(true);
    created[0].contextLost();
    h.game.actions.retryLoad();
    setHidden(false);
    await phase(h, 'ready');
    await settle();
    expect(created).toHaveLength(2);
  });

  it('shows the calm retry when the automatic load does not finish either', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const h = start();
    await phase(h, 'ready');
    holdNext = Promise.reject(new Error('a model did not arrive'));
    created[0].contextLost();
    await vi.waitFor(() => expect(h.fresh).toHaveBeenCalledTimes(1));
    await phase(h, 'retry');
    await settle();
    expect(h.hud.value.phase).toBe('retry');
    expect(created).toHaveLength(1);
  });

  it('covers a context that goes away while the save opens: one home, on the fresh canvas', async () => {
    let open!: (session: SaveSession) => void;
    const h = start(new Promise((resolve) => { open = resolve; }));
    await vi.waitFor(() => expect(created).toHaveLength(1));
    created[0].contextLost();
    await vi.waitFor(() => expect(created).toHaveLength(2));
    open(openSession());
    await phase(h, 'ready');
    expect(created[0].view.dispose).toHaveBeenCalledTimes(1);
    expect(created[1].view.dispose).not.toHaveBeenCalled();
  });
});
