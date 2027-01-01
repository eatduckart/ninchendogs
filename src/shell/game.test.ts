// @vitest-environment happy-dom
import 'fake-indexeddb/auto';
import { effect, signal, type Signal } from '@preact/signals';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import type { GameAudio } from '../audio';
import { gateValue, RELEASE_SWITCHES, setGateOverride } from '../config/gates';
import { DEFAULT_SETTINGS, type Settings } from '../config/settings';
import type { DogPack } from '../dogs/types';
import type { GameView, GameViewOptions } from '../engine/types';
import { attachGestures } from '../input/gestures';
import { useSetDefaults } from '../dev/setFixtures';
import { applyChoices } from '../dev/tabs/GatesTab';
import { RELEASE_SET } from '../dev/releaseSet';
import { addPiece, applyEvents, earn } from '../save/apply';
import { connectSaveDb, lastGoodKey, STORE_NAME, type SaveCloseReason } from '../save/db';
import { exportText, parseExportText } from '../save/exportFile';
import { emptySave } from '../save/schema';
import { openMemoryStore, openSaveStore, type SaveStore, type SaveStoreOptions } from '../save/store';
import * as sim from '../sim';
import { fakePack } from '../sim/testing';
import { PIECES, type Arrangement } from '../game/items';
import { usableCamera } from '../sim/tossPath';
import type { SimDog } from '../sim/state';
import type { DogState, Intent, SimContext, ToyState, World } from '../sim/types';
import { en } from '../strings/en';
import type { ArrangeStep, HudModel } from '../ui/types';
import { arrangeRoom } from '../save/apply';
import type { Save } from '../save/types';
import { withWallet } from '../save/wallet';
import { savedRoom } from './arranging';
import { createGame, type Game, type GameDeps } from './game';
import { BOOTING_HUD } from './hudModel';
import { createSaveSession, playerKey, type SaveSession } from './saveSession';
import { TOSS_STILL_WAIT_MS } from './tossQueue';

const created: {
  view: GameView;
  canvas: HTMLCanvasElement;
  packs: readonly DogPack[];
  quality: string;
  features: GameViewOptions['features'];
  layout: GameViewOptions['layout'];
  lightingTime: GameViewOptions['lightingTime'];
  toyInHand: GameViewOptions['toyInHand'];
  contextLost?: () => void;
}[] = [];
/** The gesture layer's sink for the latest view: what a tap or stroke on the scene sends. */
let gestureSink: ((intent: Intent) => void) | null = null;
let failNext = false;
/** When set, the next view waits for this before it is ready. */
let holdNext: Promise<void> | null = null;

vi.mock('../engine/gameView', () => ({
  createGameView: vi.fn(async (canvas: HTMLCanvasElement, packs: readonly DogPack[], options: GameViewOptions) => {
    const hold = holdNext;
    holdNext = null;
    if (hold) await hold;
    if (failNext) {
      failNext = false;
      throw new Error('a model did not arrive');
    }
    const view: GameView = {
      render: vi.fn<GameView['render']>(),
      pick: () => ({ kind: 'none' }),
      setQuality: vi.fn(),
      setReducedMotion: vi.fn(),
      setOutfit: vi.fn(),
      tossCamera: vi.fn(() => ({ aspect: 0.5, zoom: 1, pan: 0, goal: null })),
      askTossView: vi.fn(),
      setHudInsets: vi.fn(),
      tossViewReady: vi.fn(() => true),
      closeViewDone: vi.fn(() => true),
      setLayout: vi.fn(),
      markPlaces: vi.fn(),
      pickPiece: vi.fn<NonNullable<GameView['pickPiece']>>(() => ({ piece: null, at: null })),
      resize: vi.fn(),
      stats: vi.fn(),
      debug: { play: vi.fn(), mood: vi.fn(), resume: vi.fn(), framing: vi.fn(), probe: vi.fn() },
      dispose: vi.fn(),
    };
    created.push({
      view, canvas, packs, quality: options.quality, features: options.features, layout: options.layout,
      lightingTime: options.lightingTime, toyInHand: options.toyInHand, contextLost: options.onContextLost,
    });
    return view;
  }),
}));
vi.mock('../input/gestures', () => ({
  attachGestures: vi.fn((_canvas: unknown, _view: unknown, sink: (intent: Intent) => void) => {
    gestureSink = sink;
    return () => undefined;
  }),
}));
// The real simulation, watched so a test can see which intents reach it.
vi.mock('../sim', async (original) => {
  const actual = await original<typeof sim>();
  return { ...actual, stepWorld: vi.fn(actual.stepWorld) };
});

const MARK = { url: '/dogs/dog-a/mark.webp?v=0a1b2c' };
const PACKS = [fakePack('dog-a', 'picky', { mark: MARK }), fakePack('dog-b', 'food-lover')];
/** Every intent the sim has been handed so far. */
const sentIntents = (): Intent[] => vi.mocked(sim.stepWorld).mock.calls.flatMap(([, intents]) => [...intents]);
const writer = { device: 'device-a', build: 'build-1', now: () => 1_000 };

interface Harness {
  readonly game: Game;
  readonly hud: Signal<HudModel>;
  readonly settings: Signal<Settings>;
  readonly session: SaveSession;
  readonly audio: GameAudio;
  readonly fresh: ReturnType<typeof vi.fn>;
  /** Runs animation frames covering `seconds` of real time, one every `frameMs`. */
  play(seconds: number, frameMs?: number): void;
}

let frameCallback: FrameRequestCallback | null = null;
let clock = 0;

async function harness(initial: Partial<Settings> = {}, { waitForPhase = true, arrangement, store, connect, packs = PACKS }: {
  waitForPhase?: boolean;
  arrangement?: GameDeps['arrangement'];
  store?: SaveStore;
  connect?: SaveStoreOptions['connect'];
  packs?: readonly DogPack[];
} = {}): Promise<Harness> {
  const hud = signal<HudModel>(BOOTING_HUD);
  const settings = signal({ ...DEFAULT_SETTINGS, ...initial });
  const session = createSaveSession(store ?? openMemoryStore(emptySave('device-a', 'build-1', 0), writer), { ...writer, connect });
  const audio = { unlock: vi.fn(), applySettings: vi.fn(), play: vi.fn(), startMusic: vi.fn(), stopMusic: vi.fn(), suspend: vi.fn(), resume: vi.fn() };
  const canvas = document.createElement('canvas');
  const fresh = vi.fn(() => document.createElement('canvas'));
  const game = createGame({
    canvas: () => canvas,
    freshCanvas: fresh,
    settings,
    hud,
    audio,
    saves: Promise.resolve(session),
    arrangement,
    packs: () => packs,
    quality: () => {
      const chosen = settings.peek().quality;
      return chosen === 'auto' ? 'balanced' : chosen;
    },
    seed: () => 42,
    random: () => 0.5,
    onReady: vi.fn(),
  });
  game.start();
  if (waitForPhase) await vi.waitFor(() => expect(['ready', 'retry']).toContain(hud.value.phase));
  return {
    game, hud, settings, session, audio, fresh,
    play(seconds, frameMs = 1000 / 60) {
      for (let t = 0; t < seconds * 1000; t += frameMs) {
        clock += frameMs;
        frameCallback?.(clock);
      }
    },
  };
}

const bond = (s: SaveSession, which: 'real' | 'active'): number =>
  Object.values((which === 'real' ? s.real : s.active()).current().dogs).reduce((sum, dog) => sum + dog.bond, 0);

beforeEach(() => {
  // A test that wants one of the January set turns it on, so these hold whatever is decided about it.
  useSetDefaults({});
  vi.stubGlobal('indexedDB', new IDBFactory());
  created.length = 0;
  gestureSink = null;
  vi.mocked(sim.stepWorld).mockClear();
  localStorage.clear();
  failNext = false;
  holdNext = null;
  clock = 0;
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    frameCallback = cb;
    return 1;
  });
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('hand lifts in the ordinary room', () => {
  const [a, b] = PACKS.map(pack => pack.id);
  async function room(devMode = true, view: 'room' | 'close-up' = 'room') {
    setGateOverride('home.roomWag', 'wag');
    setGateOverride('home.closeUp', view);
    const { game } = await harness({ devMode });
    const sink = vi.mocked(attachGestures).mock.calls.at(-1)![2];
    const calls = vi.mocked(created[0].view.render).mock.calls;
    const frame = (ms: number) => {
      const draws = calls.length, tick = game.dev.world().tick;
      frameCallback?.(ms);
      const draw = calls.length > draws;
      const steps = game.dev.world().tick - tick;
      const lifts = draw ? [...(calls.at(-1)?.[5] ?? [])] : [];
      return { steps, draw, lifts };
    };
    const frames = (first: number, through: number, hz = 60) => {
      for (let i = first; i <= through; i++) frame(i * 1000 / hz);
    };
    const hand = (dog: string, phase: 'start' | 'move' | 'end', end?: 'lift' | 'interrupted', strokeSpeed = 80) => {
      sink({ kind: 'pet', dog, phase, region: 'back', strokeSpeed }, end);
    };
    frame(0);
    return { game, hand, frame, frames, calls, lifts: () => calls.flatMap(args => [...(args[5] ?? [])]) };
  }

  it('keeps four drawing arguments and the same intents in ordinary play with a stored dev choice', async () => {
    const r = await room(false);
    r.hand(a, 'start');
    r.game.actions.pet(b);
    r.frames(1, 90);
    r.hand(a, 'end', 'lift');
    r.frames(91, 110);
    expect(r.calls.every(args => args.length === 4)).toBe(true);
    expect(sentIntents().filter(i => i.kind === 'pet')).toEqual([
      { kind: 'pet', dog: a, phase: 'start', region: 'back', strokeSpeed: 80 },
      { kind: 'pet', dog: b, phase: 'start', region: 'back', strokeSpeed: 120 },
      { kind: 'pet', dog: b, phase: 'end', region: 'back', strokeSpeed: 120 },
      { kind: 'pet', dog: a, phase: 'end', region: 'back', strokeSpeed: 80 },
    ]);
  });

  it('waits for the step, keeps a lift through a skipped draw and uses each just once', async () => {
    const r = await room();
    for (const id of [a, b]) r.hand(id, 'start');
    r.frames(1, 90);
    r.hand(a, 'end', 'lift');
    expect(r.frame(1515)).toEqual({ steps: 0, draw: true, lifts: [] });
    expect(r.frame(1517)).toEqual({ steps: 1, draw: false, lifts: [] });
    r.hand(b, 'end', 'lift');
    expect(r.frame(1532)).toEqual({ steps: 0, draw: true, lifts: [[a, 1500]] });
    expect(r.frame(1550)).toEqual({ steps: 2, draw: true, lifts: [[b, 1517]] });
    expect(r.frame(1567).lifts).toEqual([]);
    expect(r.lifts()).toHaveLength(2);
  });

  it.each(['fresh press', 'interruption'])('a pending %s retires only the matching lift before the next step', async change => {
    const r = await room();
    for (const id of [a, b]) r.hand(id, 'start');
    r.frames(1, 90);
    r.frame(1515);
    for (const id of [a, b]) r.hand(id, 'end', 'lift');
    expect(r.frame(1517).draw).toBe(false);
    if (change === 'fresh press') r.hand(a, 'start');
    else r.hand(a, 'end', 'interrupted');
    expect(r.frame(1532)).toEqual({ steps: 0, draw: true, lifts: [[b, 1515]] });
    r.frame(1550);
    expect(r.lifts()).toHaveLength(1);
  });

  it.each([30, 60, 120])('one extended Pet key and a slow hand keep active milliseconds at %i Hz', async hz => {
    const r = await room();
    r.game.dev.setTimeScale(2);
    // A 30 Hz display eases the pacer after a few seconds.
    r.frames(1, 4 * hz, hz);
    r.game.actions.pet(a);
    r.hand(b, 'start');
    r.frames(4 * hz + 1, 5 * hz, hz);
    r.game.actions.pet(a);
    r.frames(5 * hz + 1, 5.5 * hz, hz);
    r.hand(b, 'end', 'lift', 120);
    r.frames(5.5 * hz + 1, 7 * hz, hz);
    expect(r.lifts()).toEqual([[b, 1500], [a, 2500]]);
    expect(sentIntents().filter(i => i.kind === 'pet').map(i => i.phase)).toEqual(['start', 'start', 'move', 'end', 'end']);
  });

  it.each(['pause', 'hidden', 'hidden frame', 'zero speed', 'skip', 'close-up', 'new home'])('interrupts both kinds of contact · %s', async change => {
    const r = await room(true, change === 'close-up' ? 'close-up' : 'room');
    r.game.actions.pet(b);
    r.hand(a, 'start');
    r.frames(1, 84);
    if (change === 'pause') {
      r.game.setPaused(true);
      r.frame(3500);
      r.game.setPaused(false);
    } else if (change === 'hidden') {
      const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
      document.dispatchEvent(new Event('visibilitychange'));
      hidden.mockRestore();
      document.dispatchEvent(new Event('visibilitychange'));
    } else if (change === 'hidden frame') {
      const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
      r.frame(3500);
      hidden.mockRestore();
    } else if (change === 'skip') {
      r.game.dev.skipSeconds(1);
    } else if (change === 'zero speed') {
      r.game.dev.setTimeScale(0);
      r.frame(3500);
      r.game.dev.setTimeScale(1);
    } else if (change === 'close-up') {
      r.game.actions.enterCloseUp(b);
      r.game.actions.leaveCloseUp();
    } else {
      r.game.actions.setWhoIsHome([a]);
    }
    r.hand(a, 'end', 'lift');
    const back = r.frame(4000);
    if (change === 'pause' || change.startsWith('hidden')) expect(back.steps).toBe(0);
    r.frames(241, 246);
    expect(r.lifts()).toEqual([]);
    r.hand(a, 'start');
    r.frames(247, 336);
    r.hand(a, 'end', 'lift');
    r.frames(337, 340);
    expect(r.lifts()).toEqual([[a, 1500]]);
  });

  it('sends the same end intent on cancellation, without a lift on this or a later draw', async () => {
    const r = await room();
    r.hand(a, 'start');
    r.frames(1, 90);
    r.hand(a, 'end', 'interrupted');
    r.frames(91, 96);
    expect(r.lifts()).toEqual([]);
    r.hand(a, 'start');
    r.frames(97, 186);
    r.hand(a, 'end', 'lift');
    r.frames(187, 190);
    expect(r.lifts()).toEqual([[a, 1500]]);
    const ends = sentIntents().filter(i => i.kind === 'pet' && i.phase === 'end');
    expect(ends).toHaveLength(2);
    expect(ends[0]).toEqual(ends[1]);
  });

  // A key's timer stays behind with the home it was pressed in (issue 55, S36).
  it.each([
    { keyAt: 30, again: false }, // Its end would have come 400 ms into the hand stroke.
    { keyAt: 80, again: false }, // Or more than 1.2 s into it.
    { keyAt: 30, again: true },
  ])('a key from the earlier home leaves the next clear stroke alone (key at frame $keyAt, pressed again here $again)', async ({ keyAt, again }) => {
    const r = await room();
    r.hand(b, 'start');
    r.frames(1, keyAt);
    r.game.actions.pet(a);
    r.frames(keyAt + 1, 90);
    r.hand(b, 'end', 'lift');
    r.game.actions.setWhoIsHome([a]);
    r.frames(91, 92);
    if (again) r.game.actions.pet(a);
    r.frames(93, 96);
    expect(r.lifts()).toEqual([]);
    r.hand(a, 'start');
    r.frames(97, 181);
    const ends = () => sentIntents().filter(i => i.kind === 'pet' && i.phase === 'end');
    expect(ends()).toHaveLength(0);
    r.frames(182, 183);
    expect(ends()).toHaveLength(again ? 1 : 0);
    r.hand(a, 'move');
    r.frames(184, 186);
    r.hand(a, 'end', 'lift');
    r.frames(187, 192);
    // A key pressed in this home still overlaps the hand, so that stroke stays quiet.
    const first = again ? [] : [[a, 1500]];
    expect(r.lifts()).toEqual(first);

    // Both endpoints of this next stroke fall on whole milliseconds.
    r.hand(a, 'start');
    r.frames(193, 282);
    r.hand(a, 'end', 'lift');
    r.frames(283, 286);
    expect(r.lifts()).toEqual([...first, [a, 1500]]);
  });

  it('keeps the guest input sequence to the new hand alone after an earlier key', async () => {
    const r = await room(false);
    r.game.actions.pet(a);
    r.frames(1, 6);
    r.game.actions.setWhoIsHome([a]);
    r.frames(7, 12);
    r.hand(a, 'start');
    r.frames(13, 92);
    r.hand(a, 'move');
    r.frames(93, 102);
    r.hand(a, 'end', 'lift');
    r.frames(103, 110);
    expect(r.calls.every(args => args.length === 4)).toBe(true);
    expect(sentIntents().filter(i => i.kind === 'pet').map(i => [i.phase, i.strokeSpeed])).toEqual([
      ['start', 120], ['start', 80], ['move', 80], ['end', 80],
    ]);
  });

  it('lets an earlier key go with its home once a hand from there lifts', async () => {
    const r = await room();
    r.hand(a, 'start');
    r.frames(1, 80);
    r.game.actions.pet(a);
    r.frames(81, 90);
    r.game.actions.setWhoIsHome([a]);
    r.hand(a, 'end', 'lift');
    r.frames(91, 96);
    r.hand(a, 'start');
    r.frames(97, 186);
    r.hand(a, 'end', 'lift');
    r.frames(187, 192);
    expect(r.lifts()).toEqual([[a, 1500]]);

    r.game.actions.pet(a);
    r.frames(193, 286);
    expect(r.lifts()).toEqual([[a, 1500], [a, 1500]]);
  });

  it.each([
    { earlierKey: false, next: 'key' }, { earlierKey: true, next: 'key' },
    { earlierKey: false, next: 'hand' }, { earlierKey: true, next: 'hand' },
  ])('keeps a hand held through a group change separate from a new $next (earlier key $earlierKey)', async ({ earlierKey, next }) => {
    const r = await room();
    r.hand(a, 'start');
    r.frames(1, 24);
    if (earlierKey) r.game.actions.pet(a);
    r.frames(25, 60);
    r.game.actions.setWhoIsHome([a]);
    r.frames(61, 66);
    if (next === 'key') r.game.actions.pet(a);
    else r.hand(a, 'start');
    r.frames(67, 144);
    r.hand(a, 'end', 'lift'); // The earlier hand, 1.3 s into the new input.
    r.frames(145, 156);
    if (next === 'hand') r.hand(a, 'end', 'lift');
    r.frames(157, 162);
    expect(r.lifts()).toEqual([]);

    if (next === 'hand') r.game.actions.pet(a);
    else r.hand(a, 'start');
    r.frames(163, 252);
    if (next === 'key') r.hand(a, 'end', 'lift');
    r.frames(253, 258);
    expect(r.lifts()).toEqual([[a, 1500]]);
  });

  it('only the uninterrupted slow part reaches the room and an overlap never counts', async () => {
    const r = await room();
    r.hand(a, 'start');
    r.hand(b, 'start');
    r.game.actions.pet(b);
    r.frames(1, 18);
    r.hand(a, 'move', undefined, 121);
    r.hand(a, 'move', undefined, 120);
    r.frames(19, 90);
    r.hand(a, 'end', 'lift');
    r.hand(b, 'end', 'lift');
    r.frames(91, 96);
    expect(r.lifts()).toEqual([[a, 1200]]);
  });
});

describe('a Pet key still counting when who is home changes', () => {
  const dog = PACKS[1].id;
  const CHANGE = 90;
  const HAND = 96;
  const LIFT = HAND + 90;

  /** The key at one frame, the group at another, then one hand stroke of 1.5 s, at 60 frames a second. */
  async function stroke({ key, change = true, devMode = false }: { key: number | null; change?: boolean; devMode?: boolean }) {
    const { game } = await harness({ devMode });
    const under: { contact: boolean; pats: number; care: number }[] = [];
    for (let f = 0; f <= LIFT + 6; f++) {
      if (f === key) game.actions.pet(dog);
      if (f === CHANGE && change) game.actions.setWhoIsHome([dog]);
      const at = f - HAND;
      const send = (phase: 'start' | 'move' | 'end') => gestureSink!({ kind: 'pet', dog, phase, region: 'back', strokeSpeed: 80 });
      if (at === 0) send('start');
      else if (f === LIFT) send('end');
      else if (at > 0 && f < LIFT && at % 6 === 0) send('move');
      const before = vi.mocked(sim.stepWorld).mock.results.length;
      frameCallback?.(f * 1000 / 60);
      if (at < 0 || f >= LIFT) continue;
      for (const { value } of vi.mocked(sim.stepWorld).mock.results.slice(before)) {
        const world = value as World;
        under.push({
          contact: world.dogs[dog]!.petting !== null,
          pats: world.events.filter(e => e.kind === 'cue' && e.cue === 'pat').length,
          care: world.playerCare ?? 0,
        });
      }
    }
    expect(created).toHaveLength(1);
    const touched = under.slice(under.findIndex(s => s.contact));
    const sum = (of: 'pats' | 'care') => under.reduce((total, s) => total + s[of], 0);
    return { without: touched.filter(s => !s.contact).length, pats: sum('pats'), care: sum('care') };
  }

  it.each([
    { name: 'no key', key: null },
    { name: 'a key 1 s before', key: 30 },
    { name: 'a key 0.17 s before', key: 80 },
  ])('one hand stroke is one stroke from touch to lift · $name', async ({ key }) => {
    expect(await stroke({ key })).toEqual({ without: 0, pats: 1, care: 1 });
  });

  it('with the group unchanged, a key and a hand on one dog still count as the two strokes they are', async () => {
    expect(await stroke({ key: 30, change: false })).toMatchObject({ care: 1, pats: 1 });
  });

  it('a key pressed after the change starts and ends as usual', async () => {
    const { game } = await harness();
    const frames = (first: number, through: number) => {
      for (let f = first; f <= through; f++) frameCallback?.(f * 1000 / 60);
    };
    const phases = () => sentIntents().flatMap(i => i.kind === 'pet' ? [i.phase] : []);
    game.actions.pet(dog);
    frames(0, 10);
    game.actions.setWhoIsHome([dog]);
    frames(11, 20);
    game.actions.pet(dog);
    frames(21, 109);
    expect(phases()).toEqual(['start', 'start']);
    frames(110, 112);
    expect(phases()).toEqual(['start', 'start', 'end']);
  });
});

describe('the running game', () => {
  it.each([false, true])('keeps the same floor plan for drawing and each roster, arranging enabled %s', async (enabled) => {
    setGateOverride('home.arrange', 'on');
    const box = { piece: 'linen-box', copy: 1, cell: { x: -4, z: 3 }, turns: 0 } as const;
    const arrangement = vi.fn(() => ({ placed: [box], owned: { 'linen-box': { count: 1 } } }));
    const h = await harness({ devMode: enabled }, { arrangement });
    h.play(0.1);
    const ctx = () => vi.mocked(sim.stepWorld).mock.calls.at(-1)?.[2];
    const plan = created[0].layout;
    expect(plan).toBeDefined();
    expect(plan?.placed).toEqual(enabled ? [box] : undefined);
    expect(arrangement).toHaveBeenCalledTimes(enabled ? 1 : 0);
    expect(ctx()?.layout).toBe(plan);
    h.game.actions.setWhoIsHome(['dog-b']);
    h.play(0.1);
    expect(ctx()?.layout).toBe(plan);
    expect(created).toHaveLength(1);
  });

  it.each(['today', 'wider'] as const)('checks a saved placement against the %s room before drawing or playing', async (size) => {
    setGateOverride('home.room', size);
    setGateOverride('home.arrange', 'on');
    const bed = { piece: 'bed-2', copy: 1, cell: { x: 3, z: 1 }, turns: 0 } as const;
    const saved = { placed: [bed], owned: {} };
    const h = await harness({ devMode: true }, { arrangement: () => saved });
    h.play(0.1);
    const plan = created[0].layout;
    expect(plan?.roomHalfWidth).toBe(size === 'wider' ? 2 : 1.7);
    expect(plan?.placed).toEqual(size === 'wider' ? [bed] : undefined);
    expect(vi.mocked(sim.stepWorld).mock.calls.at(-1)?.[2].layout).toBe(plan);
    expect(saved.placed).toEqual([bed]);
  });

  it('restores the authored floor when a bed would cover the second place by the player', async () => {
    setGateOverride('home.arrange', 'on');
    const bed = { piece: 'bed-2', copy: 1, cell: { x: 2, z: 1 }, turns: 0 } as const;
    const saved = { placed: [bed], owned: {} };
    const arrangement = () => saved;
    const h = await harness({ devMode: true, whoIsHome: ['dog-b'] }, { arrangement });
    expect(created[0].layout?.placed).toEqual([bed]);

    h.game.actions.setWhoIsHome('all');
    await vi.waitFor(() => expect(h.hud.value.dogs).toHaveLength(2));
    h.play(0.1);
    const plan = created[1].layout;
    expect(plan).toBeDefined();
    expect(plan?.placed).toBeUndefined();
    expect(vi.mocked(sim.stepWorld).mock.calls.at(-1)?.[2].layout).toBe(plan);
    expect(saved.placed).toEqual([bed]);
  });

  describe('arranging the room (home.arrange)', () => {
    const box = { piece: 'linen-box', copy: 1, cell: { x: 4, z: 3 }, turns: 0 } as const;
    const HERE = { x: 1.2, z: 0.8 };
    const STEPS: readonly ArrangeStep[] = [
      { kind: 'open' }, { kind: 'open', bring: 'linen-box' }, { kind: 'bring-out', item: 'linen-box' }, { kind: 'pick', piece: 'linen-box', copy: 1 },
      { kind: 'mark', by: 1 }, { kind: 'place' }, { kind: 'turn' }, { kind: 'put-away' }, { kind: 'let-be' }, { kind: 'done' },
    ];
    const lastCtx = () => vi.mocked(sim.stepWorld).mock.calls.at(-1)![2];
    const active = (h: Harness) => savedRoom(h.session.active().current());
    async function arranging(on = true) {
      if (on) setGateOverride('home.arrange', 'on');
      const h = await harness({ devMode: true });
      await h.session.selectPlayer('main', 'player-a');
      h.game.dev.enterSandbox();
      h.play(0.2);
      return h;
    }

    it('opening it goes back from a close view first, and a tap on a dog meanwhile stays in the room', async () => {
      setGateOverride('home.closeUp', 'close-up');
      const h = await arranging();
      h.session.active().update((save) => addPiece(save, 'linen-box', 4, 1_000));
      h.play(0.2);
      const [, target, sink] = vi.mocked(attachGestures).mock.calls.at(-1)!;
      sink({ kind: 'tap-dog', dog: 'dog-a' });
      expect(h.hud.value.closeUp).toBe('dog-a');
      // Beside the dog no piece of the room answers, only the way back.
      created[0].view.pick = () => ({ kind: 'prop', prop: 'toy-basket', at: HERE });
      expect(target.pick(1, 1)).toEqual({ kind: 'floor', at: lastCtx().layout.player });
      expect(created[0].view.pickPiece).not.toHaveBeenCalled();
      h.game.actions.arrange!({ kind: 'open' });
      expect(h.hud.value.arranging).toBeTruthy();
      expect(h.hud.value.closeUp).toBeNull();
      sink({ kind: 'tap-dog', dog: 'dog-a' });
      h.game.actions.pet('dog-b');
      h.play(0.1);
      expect(h.hud.value.closeUp).toBeNull();
      h.game.actions.arrange!({ kind: 'done' });
      sink({ kind: 'tap-dog', dog: 'dog-a' });
      expect(h.hud.value.closeUp).toBe('dog-a');
    });
    /** A tap on the scene: the press asks what is there, the lift sends the tap. */
    function tap(h: Harness, on: ReturnType<NonNullable<GameView['pickPiece']>>) {
      vi.mocked(created.at(-1)!.view.pickPiece!).mockReturnValueOnce(on);
      const target = vi.mocked(attachGestures).mock.calls.at(-1)![1];
      const under = target.pick(100, 600);
      if (under.kind === 'floor') gestureSink!({ kind: 'tap-floor', at: under.at });
      h.play(0.2);
    }

    it('adds nothing while it is switched off, even for a save with pieces', async () => {
      const h = await arranging(false);
      expect(h.game.dev.tryPieces()).toBe(false);
      h.session.active().update((s) => ({ ...withWallet(s), owned: { 'linen-box': { count: 1, paid: 4 } } }));
      h.session.active().update((s) => arrangeRoom(s, [box], 2_000));
      h.play(0.3);
      const save = h.session.active().current(), before = h.hud.value;
      vi.mocked(sim.stepWorld).mockClear();
      for (const step of STEPS) h.game.actions.arrange(step);
      expect(h.hud.value).toBe(before);
      expect(h.session.active().current()).toBe(save);
      h.play(0.3);
      expect(sentIntents()).toEqual([]);
      expect(h.hud.value.canArrange).toBeUndefined();
      expect(h.hud.value.arranging).toBeUndefined();
      const { view } = created[0]!;
      expect(vi.mocked(attachGestures).mock.calls.at(-1)![1]).toBe(view);
      expect(view.markPlaces).not.toHaveBeenCalled();
      expect(view.setLayout).not.toHaveBeenCalled();
      expect(lastCtx().layout.placed).toBeUndefined();
    });

    it('waits for a piece to arrange, and sample pieces stay in the sandbox', async () => {
      setGateOverride('home.arrange', 'on');
      const h = await harness({ devMode: true });
      await h.session.selectPlayer('main', 'player-a');
      h.play(0.2);
      expect(h.hud.value.canArrange ?? false).toBe(false);
      h.game.actions.arrange({ kind: 'open' });
      expect(h.hud.value.arranging ?? null).toBeNull();
      expect(h.game.dev.tryPieces()).toBe(false);
      h.game.dev.enterSandbox();
      expect(h.game.dev.tryPieces()).toBe(true);
      expect(h.hud.value.canArrange).toBe(true);
      expect(savedRoom(h.session.real.current()).owned).toEqual({});
    });

    it('is for a player who owns a piece, whatever stands in the room', async () => {
      const h = await arranging();
      // One dog at home leaves room for a bed to move. That alone is no reason to offer it.
      h.session.active().update((s) => arrangeRoom(s, [{ piece: 'bed-2', copy: 1, cell: { x: 2, z: 1 }, turns: 0 }], 2_000));
      h.play(0.3);
      expect(active(h).placed).toHaveLength(1);
      expect(h.hud.value.canArrange ?? false).toBe(false);
      h.game.actions.arrange({ kind: 'open' });
      expect(h.hud.value.arranging ?? null).toBeNull();
      h.game.dev.tryPieces();
      expect(h.hud.value.canArrange).toBe(true);
    });

    it('counts a bought piece in storage and in the room alike, and marks nothing straight after a set-down', async () => {
      const h = await arranging();
      const store = h.session.active();
      store.update((s) => ({ ...withWallet(s), owned: { 'linen-box': { count: 1, paid: 4 } } }));
      h.play(0.2);
      expect(h.hud.value.canArrange).toBe(true);
      h.game.actions.arrange({ kind: 'open', bring: 'linen-box' });
      expect(h.hud.value.arranging?.held?.place).not.toBeNull();
      h.game.actions.arrange({ kind: 'place' });
      expect(h.hud.value.arranging).toMatchObject({ stored: [], held: { inRoom: true, place: null }, note: 'placed' });
      expect(created[0]!.view.markPlaces).toHaveBeenLastCalledWith(expect.objectContaining({ marked: null }));
      h.game.actions.arrange({ kind: 'done' });
      h.play(0.2);
      expect(active(h).placed).toHaveLength(1);
      expect(h.hud.value.canArrange).toBe(true);
      h.game.actions.arrange({ kind: 'open' });
      expect(h.hud.value.arranging).toMatchObject({ stored: [], held: null });
    });

    it('tells the dev panel when the save is on the device', async () => {
      const store = await openSaveStore('main', writer), h = await harness({ devMode: true }, { store });
      store.update((save) => applyEvents(save, [{ kind: 'care', dog: 'dog-a', what: 'meal' }], 1_000));
      expect(store.hasUnsavedChanges.peek()).toBe(true);
      expect(await h.game.dev.saveKept()).toBe(true);
      expect(store.hasUnsavedChanges.peek()).toBe(false);
      vi.spyOn(h.session, 'flushDurable').mockResolvedValue({ ok: false, reason: 'timeout' });
      expect(await h.game.dev.saveKept()).toBe(false);
    });

    it('lets the dev panel follow a change that is not on the device yet', async () => {
      const store = await openSaveStore('main', writer), h = await harness({ devMode: true }, { store });
      const seen: unknown[] = [];
      onTestFinished(effect(() => void seen.push(h.game.dev.saveWaits())));
      store.update((save) => applyEvents(save, [{ kind: 'care', dog: 'dog-a', what: 'meal' }], 1_000));
      expect(h.game.dev.saveWaits()).toBe('write');
      expect(await h.game.dev.saveKept()).toBe(true);
      expect(seen).toEqual([null, 'write', null]);
    });

    it('tells it apart from a visit this device is not saving, and answers when the save cannot be asked', async () => {
      const store = await openSaveStore('main', { ...writer, connect: async () => null }), h = await harness({ devMode: true }, { store });
      expect(h.game.dev.saveWaits()).toBeNull();
      store.update((save) => applyEvents(save, [{ kind: 'care', dog: 'dog-a', what: 'meal' }], 1_000));
      expect(h.game.dev.saveWaits()).toBe('visit');
      expect(await h.game.dev.saveKept()).toBe(false);
      vi.spyOn(h.session, 'flushDurable').mockRejectedValue(new Error('no answer'));
      expect(await h.game.dev.saveKept()).toBe(false);
    });

    it('knows whether the home on screen plays this device’s choices, through dev mode off and on', async () => {
      setGateOverride('home.room', 'wider');
      const h = await harness({ devMode: false });
      const turn = (devMode: boolean): void => { h.settings.value = { ...h.settings.value, devMode }; h.game.applySettings(h.settings.value); };
      // Loaded as everyone's game, so the earlier choice waits for the next load.
      expect(h.game.dev.playsChoices()).toBe(false);
      turn(true);
      h.game.actions.retryLoad();
      await vi.waitFor(() => expect(h.hud.peek().phase).toBe('ready'));
      expect(h.game.dev.playsChoices()).toBe(true);
      turn(false);
      turn(true);
      expect(h.game.dev.playsChoices()).toBe(true);
      setGateOverride('home.room', null);
      expect(h.game.dev.playsChoices()).toBe(false);
    });

    it('offers sample pieces with the switch as the home loaded it', async () => {
      const h = await arranging(false);
      setGateOverride('home.arrange', 'on');
      expect(h.game.dev.canTryPieces()).toBe(false);
      h.game.actions.retryLoad();
      await vi.waitFor(() => expect(h.hud.value.phase).toBe('ready'));
      expect(h.game.dev.canTryPieces()).toBe(true);
      setGateOverride('home.arrange', null);
      expect([h.game.dev.canTryPieces(), h.game.dev.tryPieces()]).toEqual([true, true]);
    });

    it('reads a lift only after a press of its own while the tray is open', async () => {
      const h = await arranging();
      h.game.dev.tryPieces();
      const press = () => {
        vi.mocked(created[0]!.view.pickPiece!).mockReturnValueOnce({ piece: null, at: HERE });
        vi.mocked(attachGestures).mock.calls.at(-1)![1].pick(100, 600);
      };
      const lift = () => { gestureSink!({ kind: 'tap-floor', at: HERE }); h.play(0.1); };
      h.game.actions.arrange({ kind: 'open', bring: 'linen-box' });
      // This press ends as a drag, so no tap follows it.
      press();
      h.game.actions.arrange({ kind: 'done' });
      h.game.actions.arrange({ kind: 'open', bring: 'linen-box' });
      lift();
      expect(active(h).placed).toEqual([]);
      press();
      h.game.dev.resetSandbox();
      h.play(0.1);
      h.game.dev.tryPieces();
      h.game.actions.arrange({ kind: 'open', bring: 'linen-box' });
      lift();
      expect(active(h).placed).toEqual([]);
      press();
      lift();
      expect(active(h).placed).toEqual([box]);
    });

    it('stops for a change of who is home and for a reload, and offers itself again once the home is ready', async () => {
      const h = await arranging();
      h.game.dev.tryPieces();
      const readings: (readonly [string, boolean, boolean])[] = [];
      const stop = h.hud.subscribe(({ phase, canArrange, arranging: view }) => {
        const now = [phase, canArrange === true, !!view] as const;
        if (String(readings.at(-1)) !== String(now)) readings.push(now);
      });
      h.game.actions.arrange({ kind: 'open', bring: 'linen-box' });
      h.game.actions.setWhoIsHome(['dog-b']);
      expect(readings).toEqual([['ready', true, false], ['ready', true, true], ['ready', false, false], ['ready', true, false]]);
      h.game.actions.arrange({ kind: 'open' });
      readings.length = 0;
      h.game.actions.retryLoad();
      expect(h.hud.value).toMatchObject({ phase: 'loading', canArrange: false, arranging: null });
      await vi.waitFor(() => expect(h.hud.value.phase).toBe('ready'));
      h.play(0.2);
      expect(readings.at(-1)).toEqual(['ready', true, false]);
      expect(readings.some(([phase, can, view]) => phase !== 'ready' && (can || view))).toBe(false);
      stop();
    });

    it('sets a piece down in the running game: the same world, one new floor plan everywhere, and the save', async () => {
      const h = await arranging();
      h.game.dev.tryPieces();
      const tick = h.game.dev.world().tick, { view } = created[0]!;
      h.game.actions.arrange({ kind: 'open', bring: 'linen-box' });
      expect(h.hud.value.arranging?.held).toMatchObject({ piece: 'linen-box', inRoom: false });
      h.play(0.1);
      expect(vi.mocked(view.askTossView).mock.lastCall).toEqual(['widen']);
      expect(view.markPlaces).toHaveBeenLastCalledWith(expect.objectContaining({ held: null }));
      vi.mocked(sim.stepWorld).mockClear();
      tap(h, { piece: null, at: HERE });
      expect(active(h).placed).toEqual([box]);
      expect(lastCtx().layout.placed).toEqual([box]);
      expect(view.setLayout).toHaveBeenLastCalledWith(lastCtx().layout);
      expect(h.hud.value.arranging).toMatchObject({ held: { inRoom: true, canPutAway: true }, note: 'placed' });
      expect(created).toHaveLength(1);
      expect(h.game.dev.world().tick).toBeGreaterThan(tick);
      // The tap was for the room. Nothing about it reached the dogs.
      expect(sentIntents()).toEqual([]);
      expect(savedRoom(h.session.real.current()).placed).toEqual([]);
      h.game.actions.arrange({ kind: 'put-away' });
      h.play(0.1);
      expect(lastCtx().layout.placed ?? []).toEqual([]);
      expect(active(h)).toMatchObject({ placed: [], owned: { 'linen-box': { count: 1 } } });
      h.game.actions.arrange({ kind: 'done' });
      expect(h.hud.value.arranging).toBeNull();
      expect(view.markPlaces).toHaveBeenLastCalledWith(null);
      // Afterwards the floor invites the dogs over as usual.
      vi.spyOn(view, 'pick').mockReturnValue({ kind: 'floor', at: HERE });
      tap(h, { piece: null, at: HERE });
      expect(sentIntents().some((i) => i.kind === 'tap-floor')).toBe(true);
    });

    it('asks for each change to be written at once, in case the page closes soon, and leaves a waiting retry its delay', async () => {
      const h = await arranging();
      h.game.dev.tryPieces();
      h.game.actions.arrange({ kind: 'open', bring: 'linen-box' });
      const store = h.session.active(), flush = vi.spyOn(store, 'flush');
      const reason = vi.spyOn(store.unavailableReason, 'peek').mockReturnValue(null);
      h.game.actions.arrange({ kind: 'mark', by: 1 });
      expect(flush).not.toHaveBeenCalled();
      h.game.actions.arrange({ kind: 'place' });
      expect(flush).toHaveBeenCalledOnce();
      vi.spyOn(store.writeFailed, 'peek').mockReturnValue(true);
      h.game.actions.arrange({ kind: 'put-away' });
      expect(active(h).placed).toEqual([]);
      expect(flush).toHaveBeenCalledOnce();
      reason.mockRestore();
    });

    it('asks for the whole floor for as long as the tray is open, and for the usual view after it', async () => {
      const h = await arranging();
      h.game.dev.tryPieces();
      const ask = vi.mocked(created[0]!.view.askTossView);
      const asks = () => { ask.mockClear(); h.play(1); return [...new Set(ask.mock.calls.flat())]; };
      expect(asks()).toEqual(['follow']);
      h.game.actions.arrange({ kind: 'open', bring: 'linen-box' });
      expect(asks()).toEqual(['widen']);
      h.game.actions.arrange({ kind: 'place' });
      h.game.actions.arrange({ kind: 'let-be' });
      expect(asks()).toEqual(['widen']);
      h.game.actions.arrange({ kind: 'done' });
      expect(asks()).toEqual(['follow']);
    });

    it('keeps touches on a dog for the dog, and calls over only those free to come', async () => {
      const h = await arranging();
      h.game.dev.tryPieces();
      const [first, second] = h.game.dev.world().order as [string, string];
      h.game.dev.patchDog(second, { posture: 'nap' } as object);
      vi.mocked(sim.stepWorld).mockClear();
      h.game.actions.arrange({ kind: 'open' });
      h.play(0.05);
      expect(sentIntents()).toEqual([{ kind: 'call', dog: first }]);
      const { view } = created[0]!;
      const dog = { kind: 'dog', dog: first, region: 'back', at: HERE } as const;
      vi.spyOn(view, 'pick').mockReturnValue(dog);
      expect(vi.mocked(attachGestures).mock.calls.at(-1)![1].pick(1, 1)).toBe(dog);
      gestureSink!({ kind: 'pet', dog: first, region: 'back', phase: 'start', strokeSpeed: 80 });
      h.play(0.05);
      expect(sentIntents()).toContainEqual(expect.objectContaining({ kind: 'pet', phase: 'start' }));
      expect(h.hud.value.arranging).not.toBeNull();
    });

    it('keeps the piece in hand for a tap on the open rug, as the room reports one', async () => {
      const h = await arranging();
      h.game.dev.tryPieces();
      h.game.actions.arrange({ kind: 'open', bring: 'linen-box' });
      tap(h, { piece: { piece: 'rug', copy: 1 }, at: { x: 0, z: -0.6 } });
      expect(h.hud.value.arranging).toMatchObject({ held: { piece: 'linen-box', inRoom: false }, note: 'elsewhere' });
      expect(active(h).placed).toEqual([]);
    });

    describe('when the record changes with the tray open', () => {
      const shelf = { piece: 'low-shelf', copy: 1, cell: { x: 3, z: 3 }, turns: 0 } as const;
      const runner = { piece: 'striped-runner', copy: 1, cell: { x: -4, z: 3 }, turns: 0 } as const;
      const owned = Object.fromEntries(['linen-box', 'low-shelf', 'striped-runner'].map((id) => [id, { count: 1, paid: 2 }]));
      const placementOf = (save: Save) => withWallet(save).placement;
      const furnish = (h: Harness, placed: Parameters<typeof arrangeRoom>[1], stamp: number) =>
        h.session.real.update((s) => arrangeRoom({ ...withWallet(s), owned }, placed, stamp));
      const show = (h: Harness, placed: Parameters<typeof arrangeRoom>[1]) => {
        h.play(0.3);
        expect(lastCtx().layout.placed ?? []).toEqual(placed);
      };
      const STEP: Record<string, (h: Harness) => void> = {
        'put away': (h) => h.game.actions.arrange({ kind: 'put-away' }),
        turn: (h) => h.game.actions.arrange({ kind: 'turn' }),
        place: (h) => { h.game.actions.arrange({ kind: 'mark', by: 1 }); h.game.actions.arrange({ kind: 'place' }); },
        'a tap on a square': (h) => tap(h, { piece: null, at: { x: -1.2, z: 0.8 } }),
        'opening it again': (h) => { h.game.actions.arrange({ kind: 'open', bring: 'linen-box' }); h.game.actions.arrange({ kind: 'place' }); },
      };
      /** A guest with a box in the room, and a player whose record on this device holds a shelf and a runner. */
      async function twoRecords() {
        setGateOverride('home.arrange', 'on');
        const before = await harness({ devMode: true });
        await before.session.selectPlayer('main', 'player-b');
        furnish(before, [shelf, runner], 9_000);
        await before.session.real.flush();
        // A later visit, which has yet to open that player's record.
        const h = await harness({ devMode: true });
        await h.session.selectPlayer('main', 'player-a');
        furnish(h, [box], 5_000);
        await h.session.real.flush();
        show(h, [box]);
        h.game.actions.arrange({ kind: 'open' });
        h.game.actions.arrange({ kind: 'pick', piece: 'linen-box', copy: 1 });
        h.play(0.2);
        expect(h.hud.value.arranging?.held).toMatchObject({ piece: 'linen-box', inRoom: true });
        return h;
      }

      it.each(Object.keys(STEP))('leaves the arriving player’s room as it was, with "%s" as the first step', async (name) => {
        const h = await twoRecords();
        const earlier = placementOf(h.session.real.current());
        await h.session.selectPlayer('main', 'player-b');
        STEP[name]!(h);
        expect(placementOf(h.session.real.current())).toEqual({ chosenAt: 9_000, placed: [shelf, runner] });
        show(h, [shelf, runner]);
        if (name !== 'opening it again') expect(h.hud.value.arranging).toBeNull();
        expect(placementOf(h.session.real.current())).toEqual({ chosenAt: 9_000, placed: [shelf, runner] });
        await h.session.selectPlayer('main', 'player-a');
        expect(placementOf(h.session.real.current())).toEqual(earlier);
      });

      it.each(Object.keys(STEP))('and while that record is still opening, with "%s"', async (name) => {
        const h = await twoRecords();
        const arriving = h.session.selectPlayer('main', 'player-b');
        expect(h.session.real.status.peek()).toBe('opening');
        STEP[name]!(h);
        h.play(0.2);
        STEP[name]!(h);
        await arriving;
        expect(placementOf(h.session.real.current())).toEqual({ chosenAt: 9_000, placed: [shelf, runner] });
        show(h, [shelf, runner]);
        expect(h.hud.value.arranging).toBeNull();
      });

      it('and for a guest who signs in with the tray open', async () => {
        setGateOverride('home.arrange', 'on');
        const before = await harness({ devMode: true });
        await before.session.selectPlayer('main', 'player-b');
        furnish(before, [shelf, runner], 9_000);
        await before.session.real.flush();
        const h = await harness({ devMode: true });
        furnish(h, [box], 12_000);
        show(h, [box]);
        const guest = h.session.real;
        h.game.actions.arrange({ kind: 'open' });
        h.game.actions.arrange({ kind: 'pick', piece: 'linen-box', copy: 1 });
        await h.session.selectPlayer('main', 'player-b');
        h.game.actions.arrange({ kind: 'put-away' });
        expect(placementOf(h.session.real.current())).toEqual({ chosenAt: 9_000, placed: [shelf, runner] });
        show(h, [shelf, runner]);
        expect(placementOf(guest.current())).toEqual({ chosenAt: 12_000, placed: [box] });
      });

      it('closes the tray for the sandbox and for a fresh one, and follows each', async () => {
        const h = await twoRecords();
        h.game.dev.enterSandbox();
        h.game.actions.arrange({ kind: 'put-away' });
        expect(active(h).placed).toEqual([box]);
        h.play(0.2);
        expect(h.hud.value.arranging).toBeNull();
        h.game.actions.arrange({ kind: 'open' });
        h.game.actions.arrange({ kind: 'pick', piece: 'linen-box', copy: 1 });
        h.game.actions.arrange({ kind: 'put-away' });
        show(h, []);
        h.game.dev.resetSandbox();
        h.game.actions.arrange({ kind: 'bring-out', item: 'low-shelf' });
        h.game.actions.arrange({ kind: 'place' });
        expect(active(h).placed).toEqual([box]);
        show(h, [box]);
        expect(placementOf(h.session.real.current())).toEqual({ chosenAt: 5_000, placed: [box] });
      });

      it('builds on a room that arrives from another device while the tray is open', async () => {
        const h = await twoRecords();
        const { real } = h.session, theirs = arrangeRoom(real.current(), [runner, shelf], Date.now() + 60_000);
        real.joinCopy(theirs);
        // The very next step, before any picture was drawn: nothing of theirs is taken back.
        h.game.actions.arrange({ kind: 'place' });
        expect(placementOf(real.current())).toEqual(placementOf(theirs));
        show(h, [shelf, runner]);
        expect(h.hud.value.arranging).toMatchObject({ held: { piece: 'linen-box', inRoom: false }, stored: [{ item: 'linen-box', count: 1 }] });
        h.game.actions.arrange({ kind: 'pick', piece: 'low-shelf', copy: 1 });
        h.game.actions.arrange({ kind: 'put-away' });
        expect(active(h).placed).toEqual([runner]);
        expect(placementOf(real.current())!.chosenAt).toBeGreaterThan(placementOf(theirs)!.chosenAt);
      });

      it('writes nothing while a room that arrived waits for a dog to step aside, then shows it', async () => {
        const h = await twoRecords();
        const { real } = h.session;
        const [dog] = h.game.dev.world().order as [string];
        const stand = (pos: { x: number; z: number }) => {
          const w = h.game.dev.world().dogs as Record<string, DogState>;
          w[dog] = { ...w[dog]!, pos, posture: 'nap', posturePhase: 'hold' };
        };
        const theirs = arrangeRoom(real.current(), [shelf], Date.now() + 60_000);
        const free = h.game.dev.world().dogs[dog]!.pos;
        stand({ x: 1.05, z: 0.8 });
        real.joinCopy(theirs);
        h.game.actions.arrange({ kind: 'put-away' });
        expect(h.hud.value.arranging?.note).toBe('notReady');
        expect(h.hud.value.canArrange).toBe(false);
        expect(placementOf(real.current())).toEqual(placementOf(theirs));
        expect(created[0]!.view.setLayout).not.toHaveBeenCalledWith(expect.objectContaining({ placed: [shelf] }));
        h.game.actions.arrange({ kind: 'done' });
        h.game.actions.arrange({ kind: 'open' });
        expect(h.hud.value.arranging).toBeNull();
        stand(free);
        h.play(1.2);
        expect(lastCtx().layout.placed).toEqual([shelf]);
        expect(h.hud.value.canArrange).toBe(true);
        expect(placementOf(real.current())).toEqual(placementOf(theirs));
      });

      it('leaves a room that does not fit this home in the save, and the room on screen as it is', async () => {
        const h = await twoRecords();
        const { real } = h.session, middle = { ...shelf, cell: { x: 0, z: 2 } };
        h.game.actions.arrange({ kind: 'done' });
        real.joinCopy(arrangeRoom(real.current(), [middle], Date.now() + 60_000));
        show(h, [box]);
        expect(active(h).placed).toEqual([middle]);
        expect(h.hud.value.canArrange).toBe(true);
      });

      describe('an arriving record shows its own room or the usual one, never the room before it', () => {
        const misfit = { ...shelf, cell: { x: 0, z: 2 } };
        /** This device's storage, as the next record to open finds it. */
        const device = { storage: 'open' as 'open' | 'late' | 'closed', let: () => {} };
        const connect: SaveStoreOptions['connect'] = async (closed) => {
          if (device.storage === 'closed') return null;
          if (device.storage === 'late') await new Promise<void>((resolve) => { device.let = resolve; });
          return connectSaveDb(closed);
        };
        const shown = () => lastCtx().layout.placed ?? [];
        const settle = async (h: Harness) => {
          for (let i = 0; i < 8; i++) { h.play(0.2); await new Promise((resolve) => setTimeout(resolve, 0)); }
        };

        /** A box on screen with the tray open. The next record holds `theirs` on this device, or one only a newer version reads. */
        async function visit(way: Way, theirs: Parameters<typeof arrangeRoom>[1] | 'newer') {
          setGateOverride('home.arrange', 'on');
          device.storage = 'open';
          const guest = way === 'guest';
          const before = await harness({ devMode: true }, { store: await openSaveStore('main', writer) });
          await before.session.selectPlayer('main', guest ? null : 'player-b');
          if (theirs !== 'newer') furnish(before, theirs, 9_000);
          else before.session.real.update((s) => applyEvents(s, [{ kind: 'care', dog: 'dog-a', what: 'meal' }], 1_000));
          expect((await before.session.real.flushDurable()).ok).toBe(true);
          const key = guest ? before.session.real.guestKey('main')! : playerKey('main', 'player-b');
          const h = await harness({ devMode: true }, { store: guest ? await openSaveStore('main', writer) : openMemoryStore(emptySave('device-a', 'build-1', 0), writer), connect });
          if (way !== 'sign-in') await h.session.selectPlayer('main', 'player-a');
          furnish(h, [box], 5_000);
          show(h, [box]);
          if (theirs === 'newer') {
            const db = (await connectSaveDb(() => undefined))!;
            for (const at of [key, lastGoodKey(key)]) await db.put(STORE_NAME, { schema: 99 } as unknown as Save, at);
            db.close();
          }
          h.game.actions.arrange({ kind: 'open' });
          h.game.actions.arrange({ kind: 'pick', piece: 'linen-box', copy: 1 });
          expect(h.hud.value.arranging?.held).toMatchObject({ inRoom: true });
          return h;
        }
        /** Another player, a player to the guest, a guest who signs in, and the sandbox over a record that has just arrived. */
        type Way = 'player' | 'guest' | 'sign-in' | 'sandbox';
        const WAYS: readonly Way[] = ['player', 'guest', 'sign-in', 'sandbox'];
        const arrive = async (h: Harness, way: Way) => {
          const ready = h.session.selectPlayer('main', way === 'guest' ? null : 'player-b');
          if (device.storage !== 'late') await ready;
          if (way === 'sandbox') h.game.dev.enterSandbox();
          await ready;
        };

        it.each(WAYS)('%s, complete: its own room, the usual one for one never arranged or one that does not fit', async (way) => {
          for (const [theirs, seen] of [[[shelf, runner], [shelf, runner]], [[], []], [[misfit], []]] as const) {
            vi.stubGlobal('indexedDB', new IDBFactory());
            const h = await visit(way, theirs);
            await arrive(h, way);
            await settle(h);
            expect(shown()).toEqual(seen);
            expect(h.hud.value).toMatchObject({ arranging: null, canArrange: true });
            // Whatever the screen shows, the record keeps its own list until the player makes a choice.
            expect(active(h).placed).toEqual(theirs);
          }
        });

        it.each(WAYS)('%s, still opening: nothing changes until it has opened, then its room', async (way) => {
          const h = await visit(way, [shelf, runner]);
          device.storage = 'late';
          const ready = arrive(h, way);
          await settle(h);
          expect(shown()).toEqual([box]);
          expect(h.hud.value).toMatchObject({ arranging: null, canArrange: false });
          device.storage = 'open';
          device.let();
          await ready;
          await settle(h);
          if (way === 'sandbox') {
            // It began from part of a record, so it waits for a deliberate reset.
            expect(shown()).toEqual([]);
            h.game.dev.resetSandbox();
            await settle(h);
          }
          expect(shown()).toEqual([shelf, runner]);
          expect(h.hud.value.canArrange).toBe(true);
        });

        it.each(WAYS)('%s, held by a newer version: the usual room, and nothing to arrange', async (way) => {
          const h = await visit(way, 'newer');
          await arrive(h, way);
          await settle(h);
          expect(h.session.real.unavailableReason.peek()).toBe('newer');
          expect(shown()).toEqual([]);
          expect(h.hud.value).toMatchObject({ arranging: null, canArrange: false });
          h.game.actions.arrange({ kind: 'open', bring: 'linen-box' });
          expect(h.hud.value.arranging).toBeNull();
        });

        it.each(WAYS)('%s, storage closed: the usual room, then its own once the storage opens', async (way) => {
          const h = await visit(way, [shelf, runner]);
          device.storage = 'closed';
          await arrive(h, way);
          await settle(h);
          expect(shown()).toEqual([]);
          expect(h.hud.value).toMatchObject({ arranging: null, canArrange: false });
          device.storage = 'open';
          expect(await h.session.real.retryStorage()).toBe(true);
          if (way === 'sandbox') h.game.dev.resetSandbox();
          await settle(h);
          expect(shown()).toEqual([shelf, runner]);
          expect(h.hud.value.canArrange).toBe(true);
        });

        it('waits for a dog on the runner before the usual room comes back', async () => {
          const h = await visit('player', 'newer');
          const w = h.game.dev.world().dogs as Record<string, DogState>, [dog] = h.game.dev.world().order as [string];
          h.game.actions.arrange({ kind: 'done' });
          const { real } = h.session;
          real.joinCopy(arrangeRoom(real.current(), [{ ...runner, cell: { x: 3, z: 3 } }], Date.now() + 60_000));
          show(h, [{ ...runner, cell: { x: 3, z: 3 } }]);
          const free = w[dog]!.pos;
          const stand = (pos: { x: number; z: number }) => {
            const dogs = h.game.dev.world().dogs as Record<string, DogState>;
            dogs[dog] = { ...dogs[dog]!, pos, posture: 'nap', posturePhase: 'hold' };
          };
          stand({ x: 1.05, z: 0.8 });
          await arrive(h, 'player');
          await settle(h);
          expect(shown()).toHaveLength(1);
          stand(free);
          h.play(1.2);
          expect(shown()).toEqual([]);
        });

        it('has the usual room while a toy lies where its own piece goes, then its own', async () => {
          const h = await visit('player', [shelf, runner]);
          h.game.actions.arrange({ kind: 'done' });
          const toys = () => h.game.dev.world().toys as Record<string, ToyState>, [id] = Object.keys(toys()) as [string], { pos } = toys()[id]!;
          toys()[id] = { ...toys()[id]!, pos: { x: -1.05, z: 0.8 } };
          await arrive(h, 'player');
          await settle(h);
          expect(shown()).toEqual([]);
          expect(h.hud.value.canArrange).toBe(false);
          expect(active(h).placed).toEqual([shelf, runner]);
          toys()[id] = { ...toys()[id]!, pos };
          h.play(1.2);
          expect(shown()).toEqual([shelf, runner]);
          expect(h.hud.value.canArrange).toBe(true);
        });

        it('keeps the room of a player whose own record is taken over by a newer version', async () => {
          setGateOverride('home.arrange', 'on');
          let close!: (reason?: SaveCloseReason) => void;
          const h = await harness({ devMode: true }, { connect: (closed) => { close = closed; return connectSaveDb(closed); } });
          await h.session.selectPlayer('main', 'player-a');
          furnish(h, [box], 5_000);
          show(h, [box]);
          close('blocking');
          expect(h.session.real.unavailableReason.peek()).toBe('newer');
          show(h, [box]);
          expect(h.hud.value.canArrange).toBe(false);
        });

        it('and of one the home opened with', async () => {
          setGateOverride('home.arrange', 'on');
          let close!: (reason?: SaveCloseReason) => void;
          const store = await openSaveStore('main', { ...writer, connect: (closed) => { close = closed; return connectSaveDb(closed); } });
          store.update((s) => arrangeRoom({ ...withWallet(s), owned }, [box], 5_000));
          expect((await store.flushDurable()).ok).toBe(true);
          const h = await harness({ devMode: true }, { store, arrangement: () => savedRoom(store.current()) });
          show(h, [box]);
          close('blocking');
          show(h, [box]);
        });

        it('offers places for everyone who lives here again after a visit whose room was still waiting', async () => {
          setGateOverride('home.arrange', 'on');
          const before = await harness({ devMode: true });
          await before.session.selectPlayer('main', 'player-b');
          before.session.real.update((s) => arrangeRoom({ ...withWallet(s), owned: { 'low-shelf': { count: 1, paid: 2 } } }, [shelf], 9_000));
          expect((await before.session.real.flushDurable()).ok).toBe(true);
          const h = await harness({ devMode: true, whoIsHome: ['dog-b'] });
          await h.session.selectPlayer('main', 'player-a');
          furnish(h, [box], 5_000);
          show(h, [box]);
          const dogs = h.game.dev.world().dogs as Record<string, DogState>, [dog] = h.game.dev.world().order as [string], { pos } = dogs[dog]!;
          dogs[dog] = { ...dogs[dog]!, pos: { x: 1.05, z: 0.8 }, posture: 'nap', posturePhase: 'hold' };
          await h.session.selectPlayer('main', 'player-b');
          show(h, [box]);
          await h.session.selectPlayer('main', 'player-a');
          (h.game.dev.world().dogs as Record<string, DogState>)[dog] = { ...h.game.dev.world().dogs[dog]!, pos };
          show(h, [box]);
          h.game.actions.arrange({ kind: 'open' });
          // With one dog home a bed could move. With both it could not.
          expect(h.hud.value.arranging?.room).toEqual([{ piece: 'linen-box', copy: 1 }]);
        });
      });

      it('keeps the arranged room for everyone who lives here, whoever is home today', async () => {
        setGateOverride('home.arrange', 'on');
        const h = await harness({ devMode: true, whoIsHome: ['dog-b'] });
        await h.session.selectPlayer('main', 'player-a');
        furnish(h, [], 5_000);
        h.play(0.3);
        h.game.actions.arrange({ kind: 'open' });
        // With one dog home a bed could stand by the player. With both it could not, and the whole room would not fit.
        expect(h.hud.value.arranging?.room).toEqual([]);
        tap(h, { piece: { piece: 'bed-2', copy: 1 }, at: { x: 1, z: 0.15 } });
        expect(h.hud.value.arranging).toMatchObject({ held: { piece: 'bed-2', place: null }, note: 'noSpace' });
      });
    });

    describe('with a toy or a dog in hand as the tray opens', () => {
      const [other] = PACKS.map((pack) => pack.id).slice(1) as [string];
      const drag = () => vi.mocked(attachGestures).mock.calls.at(-1)![3]!;
      const aim = { x: 0.32, z: -0.41 };
      const lift = () => { gestureSink!({ kind: 'toss-toy', toy: 'ball', to: aim, aim }); drag().aiming(null); };
      const thrown = () => sentIntents().filter((i) => i.kind === 'toss-toy');
      async function home() {
        setGateOverride('play.dragToss', 'drag');
        const h = await arranging();
        h.game.dev.tryPieces();
        return h;
      }

      it('puts a toy in hand back, and its lift throws nothing', async () => {
        const h = await home();
        drag().aiming('ball');
        h.play(0.1);
        expect(created[0]!.toyInHand!('ball')).toBe(true);
        h.game.actions.arrange({ kind: 'open', bring: 'linen-box' });
        expect(created[0]!.toyInHand!('ball')).toBe(false);
        expect(h.hud.value.tossViewActive).toBe(false);
        lift();
        h.play(0.3);
        expect(thrown()).toEqual([]);
        expect(h.game.dev.world().toys.ball!.inFlight).toBeNull();
      });

      it('leaves a toy lying when the finger on it first moves with the tray open, and gives it back after', async () => {
        const h = await home();
        h.game.actions.arrange({ kind: 'open', bring: 'linen-box' });
        drag().aiming('ball');
        expect(created[0]!.toyInHand!('ball')).toBe(false);
        lift();
        h.play(0.3);
        expect(thrown()).toEqual([]);
        h.game.actions.arrange({ kind: 'done' });
        drag().aiming('ball');
        expect(created[0]!.toyInHand!('ball')).toBe(true);
        lift();
        h.play(0.1);
        expect(thrown()).toHaveLength(1);
      });

      it('lets a toss already asked for go by its own limit while the view draws back, and the piece waits for it to land', async () => {
        const h = await home();
        vi.mocked(created[0]!.view.tossViewReady).mockReturnValue(false);
        h.game.actions.tossToy('ball');
        h.game.actions.arrange({ kind: 'open', bring: 'linen-box' });
        h.play(TOSS_STILL_WAIT_MS / 1000 - 0.2);
        expect(thrown()).toEqual([]);
        h.play(0.3);
        expect(thrown()).toHaveLength(1);
        expect(h.game.dev.world().toys.ball!.inFlight).not.toBeNull();
        h.game.actions.arrange({ kind: 'place' });
        expect(h.hud.value.arranging?.note).toBe('inUse');
        expect(active(h).placed).toEqual([]);
        for (let i = 0; i < 40 && h.game.dev.world().toys.ball!.inFlight; i++) h.play(0.1);
        h.play(0.2);
        expect(h.hud.value.arranging?.note).toBeNull();
      });

      it.each(['key', 'hand'] as const)('ends a stroke of the %s begun before it just once, and leaves the other dog to come', async (by) => {
        const h = await home();
        h.play(0.5);
        vi.mocked(sim.stepWorld).mockClear();
        const send = (phase: 'start' | 'move' | 'end') => gestureSink!({ kind: 'pet', dog: other, region: 'back', phase, strokeSpeed: 80 });
        if (by === 'key') h.game.actions.pet(other); else send('start');
        h.play(0.3);
        h.game.actions.arrange({ kind: 'open', bring: 'linen-box' });
        h.game.actions.arrange({ kind: 'place' });
        expect(h.game.dev.world().dogs[other]!.petting).not.toBeNull();
        for (let i = 0; i < 6; i++) { if (by === 'hand') send('move'); h.play(0.15); }
        expect(h.game.dev.world().dogs[other]!.petting).not.toBeNull();
        if (by === 'hand') send('end');
        h.play(1);
        expect(h.game.dev.world().dogs[other]!.petting).toBeNull();
        const phases = sentIntents().flatMap((i) => (i.kind === 'pet' ? [i.phase] : []));
        expect([phases.filter((p) => p === 'start'), phases.filter((p) => p === 'end')]).toEqual([['start'], ['end']]);
        expect(active(h).placed).toHaveLength(1);
        expect(h.hud.value.arranging).not.toBeNull();
      });
    });

    it('lets a toss chosen just before it go in the wide view, as any other', async () => {
      const h = await arranging();
      h.game.dev.tryPieces();
      vi.mocked(created[0]!.view.tossViewReady).mockReturnValue(false);
      h.game.actions.tossToy('rope');
      h.game.actions.arrange({ kind: 'open' });
      h.play(0.1);
      vi.mocked(created[0]!.view.tossViewReady).mockReturnValue(true);
      h.play(0.1);
      expect(sentIntents().some((i) => i.kind === 'toss-toy')).toBe(true);
    });

    it('calls the dogs over once, however often it is opened', async () => {
      const h = await arranging();
      h.game.dev.tryPieces();
      h.game.actions.arrange({ kind: 'open' });
      h.play(0.1);
      vi.mocked(sim.stepWorld).mockClear();
      h.game.actions.arrange({ kind: 'open', bring: 'low-shelf' });
      h.play(0.1);
      expect(sentIntents()).toEqual([]);
      expect(h.hud.value.arranging?.held).toMatchObject({ piece: 'low-shelf' });
    });

    it('waits for a toy on its way, and for the record while it is held', async () => {
      const h = await arranging();
      h.game.dev.tryPieces();
      h.game.actions.arrange({ kind: 'open', bring: 'linen-box' });
      const store = h.session.active();
      const balance = vi.spyOn(store, 'walletBalance').mockReturnValue(null);
      tap(h, { piece: null, at: HERE });
      expect(h.hud.value.arranging).toMatchObject({ held: { inRoom: false }, note: 'notReady' });
      expect(h.hud.value.canArrange).toBe(false);
      balance.mockRestore();
      const toys = h.game.dev.world().toys as Record<string, ToyState>;
      const [id, toy] = Object.entries(toys)[0]!;
      toys[id] = { ...toy, inFlight: { from: toy.pos, to: toy.pos, startedAt: 0, duration: 9, height: 0, arc: 0 } };
      h.game.actions.arrange({ kind: 'place' });
      toys[id] = toy;
      expect(h.hud.value.arranging?.note).toBe('inUse');
      expect(active(h).placed).toEqual([]);
      h.game.actions.arrange({ kind: 'place' });
      expect(active(h).placed).toHaveLength(1);
    });

    describe('and the room has two sizes (home.room)', () => {
      /** Beside the rug: a square only the wider room has. And one that both have. */
      const wideBox = { ...box, cell: { x: 3, z: -1 } };
      const owned = { 'linen-box': { count: 2, paid: 8 } };
      /** A visit in this size, on a record that is on the device already. */
      async function visit(size: 'today' | 'wider', store: SaveStore) {
        setGateOverride('home.arrange', 'on');
        setGateOverride('home.room', size);
        const h = await harness({ devMode: true }, { store, arrangement: () => savedRoom(store.current()) });
        h.play(0.3);
        return h;
      }
      const shown = () => lastCtx().layout;
      const memory = (placed: Arrangement) => {
        const store = openMemoryStore(emptySave('device-a', 'build-1', 0), writer);
        store.update((s) => arrangeRoom({ ...withWallet(s), owned }, placed, 5_000));
        return store;
      };

      it('keeps a list from the wider room through a whole visit to the usual one, and shows it again after', async () => {
        const store = memory([wideBox]), kept = () => withWallet(store.current()).placement;
        const before = structuredClone(kept());
        const usual = await visit('today', store);
        expect(shown().roomHalfWidth).toBe(1.7);
        expect(shown().placed ?? []).toEqual([]);
        // Looking round with the tray open, and even a piece in hand, writes nothing down.
        usual.game.actions.arrange({ kind: 'open' });
        expect(usual.hud.value.arranging).toMatchObject({ stored: [{ item: 'linen-box', count: 2 }], held: null });
        for (const step of [{ kind: 'bring-out', item: 'linen-box' }, { kind: 'mark', by: 1 }, { kind: 'turn' }, { kind: 'put-away' }, { kind: 'let-be' }, { kind: 'done' }] as const) {
          usual.game.actions.arrange(step);
          usual.play(0.2);
        }
        usual.game.actions.setWhoIsHome(['dog-b']);
        usual.play(1);
        expect(kept()).toEqual(before);
        const wider = await visit('wider', store);
        expect(shown().roomHalfWidth).toBe(2);
        expect(shown().placed).toEqual([wideBox]);
        wider.play(0.5);
        expect(kept()).toEqual(before);
      });

      it('shows a list from the usual room as it is in the wider one', async () => {
        const store = memory([box]);
        const h = await visit('wider', store);
        expect(shown().placed).toEqual([box]);
        h.game.actions.arrange({ kind: 'open' });
        h.game.actions.arrange({ kind: 'done' });
        expect(savedRoom(store.current()).placed).toEqual([box]);
      });

      it('starts a new list from the usual room only once the player sets a piece down there', async () => {
        const store = memory([wideBox]);
        const h = await visit('today', store);
        h.game.actions.arrange({ kind: 'open', bring: 'linen-box' });
        expect(savedRoom(store.current()).placed).toEqual([wideBox]);
        h.game.actions.arrange({ kind: 'place' });
        expect(h.hud.value.arranging?.note).toBe('placed');
        const [placed, ...rest] = savedRoom(store.current()).placed;
        expect(rest).toEqual([]);
        expect(Math.abs(placed!.cell.x)).toBeGreaterThanOrEqual(3);
        expect(placed!.cell.z).toBe(3);
        // Nothing owned is gone: both boxes are still the player's.
        expect(savedRoom(store.current()).owned['linen-box']?.count).toBe(2);
      });

      it('offers and keeps places by the plan of the visit, also after the size changes on a reload', async () => {
        const store = memory([]);
        const h = await visit('wider', store);
        h.game.actions.arrange({ kind: 'open', bring: 'linen-box' });
        expect(h.hud.value.arranging?.held?.place?.of).toBeGreaterThan(4);
        tap(h, { piece: null, at: { x: 0.9, z: -0.4 } });
        expect(shown().placed).toEqual([wideBox]);
        expect(shown().roomHalfWidth).toBe(2);
        expect(savedRoom(store.current()).placed).toEqual([wideBox]);
        // Another size takes effect on the next load, never under the dogs' feet.
        setGateOverride('home.room', 'today');
        h.play(0.5);
        expect(shown().roomHalfWidth).toBe(2);
        h.game.actions.retryLoad();
        await vi.waitFor(() => expect(created).toHaveLength(2));
        await vi.waitFor(() => expect(h.hud.value.phase).toBe('ready'));
        h.play(0.3);
        expect(shown().roomHalfWidth).toBe(1.7);
        expect(savedRoom(store.current()).placed).toEqual([wideBox]);
        h.game.actions.arrange({ kind: 'open', bring: 'linen-box' });
        expect(h.hud.value.arranging?.held?.place?.of).toBeLessThanOrEqual(4);
      });

      it('keeps the wider list on this device when another device in the usual size only looks at it', async () => {
        const store = memory([wideBox]);
        const h = await visit('today', store);
        const joined = arrangeRoom(store.current(), [{ ...wideBox, copy: 2 }], 9_000);
        store.joinCopy(joined);
        h.play(1.5);
        expect(shown().placed ?? []).toEqual([]);
        expect(savedRoom(store.current()).placed).toEqual([{ ...wideBox, copy: 2 }]);
      });
    });

    it('opens again with the kept room, and follows one that arrives while playing', async () => {
      setGateOverride('home.arrange', 'on');
      const kept: { session?: SaveSession } = {};
      const h = await harness({ devMode: true }, { arrangement: () => kept.session && savedRoom(kept.session.active().current()) });
      kept.session = h.session;
      await h.session.selectPlayer('main', 'player-a');
      h.game.dev.enterSandbox();
      h.play(0.2);
      h.game.dev.tryPieces();
      const joined = arrangeRoom(h.session.active().current(), [box], 5_000);
      h.session.active().joinCopy(joined);
      const { view } = created[0]!;
      h.play(0.3);
      expect(view.setLayout).toHaveBeenCalledTimes(1);
      expect(lastCtx().layout.placed).toEqual([box]);
      h.play(0.5);
      expect(view.setLayout).toHaveBeenCalledTimes(1);
      h.game.actions.arrange({ kind: 'open' });
      h.game.actions.setWhoIsHome(['dog-b']);
      h.play(0.1);
      expect(h.hud.value.arranging).toBeNull();
      expect(lastCtx().layout.placed).toEqual([box]);
      h.game.actions.retryLoad();
      await vi.waitFor(() => expect(created).toHaveLength(2));
      expect(created[1]!.layout?.placed).toEqual([box]);
    });
  });

  it.each([false, true])('shares one set of release options across each view and its worlds, dev mode %s', async (devMode) => {
    for (const sw of RELEASE_SWITCHES) setGateOverride(sw.key, sw.recommended);
    const h = await harness({ devMode });
    h.play(0.1);
    const features = created[0].features;
    expect(vi.mocked(sim.stepWorld).mock.calls.at(-1)?.[2].layout.roomHalfWidth).toBe(devMode ? 2 : 1.7);
    expect(features).toEqual(Object.fromEntries(RELEASE_SWITCHES.map((sw) => [sw.key, gateValue(sw.key, devMode)])));
    expect(vi.mocked(sim.stepWorld).mock.calls.at(-1)?.[2].features).toBe(features);
    expect(h.hud.value.features).toBe(features);
    // The same view can start a new world. Its options apply until the view is reloaded.
    setGateOverride('home.closeUp', 'close-up-expressions');
    h.game.actions.setWhoIsHome(['dog-b']);
    h.play(0.1);
    expect(created).toHaveLength(1);
    expect(vi.mocked(sim.stepWorld).mock.calls.at(-1)?.[2].features).toBe(features);
    expect(h.hud.value.features).toBe(features);
    if (devMode) expect(features?.['home.closeUp']).toBe('close-up');
  });

  it('reads practice privately once at the start of a world from that save', async () => {
    setGateOverride('play.fetchPractice', 'practice');
    const h = await harness({ devMode: true });
    const play = { kind: 'care', dog: 'dog-b', what: 'play' } as const;
    const values = () => vi.mocked(sim.stepWorld).mock.calls.at(-1)?.[2].features?.practice;
    h.play(0.1);
    const before = values();
    h.session.active().update((s) => applyEvents(s, Array(25).fill(play), 100));
    h.play(0.1);
    expect(values()).toBe(before);
    h.game.actions.setWhoIsHome(['dog-b']);
    h.play(0.1);
    expect(values()?.['dog-b']).toBeCloseTo(1 - Math.exp(-1), 10);
    expect(values()).not.toHaveProperty('dog-a');
    expect(h.hud.value.features).not.toHaveProperty('practice');
    expect(created[0].features).not.toHaveProperty('practice');
    h.session.active().update((s) => applyEvents(s, [play], 200));
    h.play(0.1);
    expect(values()?.['dog-b']).toBeCloseTo(1 - Math.exp(-1), 10);
    expect(h.session.active().current().dogs['dog-b'].plays).toBe(26);
  });

  it('reads the current daylight preference without rebuilding the view or passing time to the sim', async () => {
    const h = await harness({ devMode: true });
    const read = created[0].lightingTime!;
    expect(read()).toBeInstanceOf(Date);
    h.settings.value = { ...h.settings.value, keepDaytime: true };
    expect(read()).toBeNull();
    h.play(0.1);
    expect(created).toHaveLength(1);
    expect(vi.mocked(sim.stepWorld).mock.calls.at(-1)?.[2]).not.toHaveProperty('lightingTime');
  });

  it.each(['close-up', 'close-up-expressions'])('can name and clear the camera subject for %s without pointer input', async (option) => {
    setGateOverride('home.closeUp', option);
    const h = await harness({ devMode: true });
    h.game.actions.enterCloseUp('visitor');
    expect(h.hud.value.closeUp).toBeNull();
    h.game.actions.enterCloseUp('dog-a');
    expect(h.hud.value.closeUp).toBe('dog-a');
    h.play(0.1);
    expect(vi.mocked(created[0].view.render).mock.calls.at(-1)?.[3]).toBe('dog-a');
    h.game.actions.leaveCloseUp();
    expect(h.hud.value.closeUp).toBeNull();
    h.game.actions.enterCloseUp('dog-a');
    h.game.actions.setWhoIsHome(['dog-b']);
    expect(h.hud.value.closeUp).toBeNull();
  });

  describe('coming closer to a dog (G20 home.closeUp)', () => {
    /** The scene as the gesture layer sees it, and a hand on it. */
    async function close(ready = () => true) {
      setGateOverride('home.closeUp', 'close-up');
      const h = await harness({ devMode: true });
      const { view } = created[0];
      view.tossViewReady = vi.fn(ready);
      view.closeViewDone = vi.fn(ready);
      const [, target, sink] = vi.mocked(attachGestures).mock.calls.at(-1)!;
      const subject = () => h.hud.value.closeUp;
      const tap = (dog: string) => sink({ kind: 'tap-dog', dog });
      const beside = () => sink({ kind: 'tap-floor', at: { x: 0.3, z: 0.2 } });
      const stroke = (dog: string, phase: 'start' | 'move' | 'end') =>
        sink({ kind: 'pet', dog, phase, region: 'back', strokeSpeed: 80 }, phase === 'end' ? 'lift' : undefined);
      h.play(0.1);
      vi.mocked(sim.stepWorld).mockClear();
      return { ...h, view, target, subject, tap, beside, stroke };
    }

    it('a tap comes closer and already counts as noticing the dog, and the stay begins with it', async () => {
      const h = await close();
      h.tap('dog-a');
      expect(h.subject()).toBe('dog-a');
      h.play(0.1);
      expect(sentIntents()).toEqual([{ kind: 'tap-dog', dog: 'dog-a' }, { kind: 'attend', dog: 'dog-a' }]);
      expect(vi.mocked(h.view.render).mock.calls.at(-1)?.[3]).toBe('dog-a');
    });

    it('a stroke begun in the room stays one: it pets, and the camera stays', async () => {
      const h = await close();
      h.stroke('dog-a', 'start');
      h.play(0.5);
      h.stroke('dog-a', 'end');
      h.play(0.1);
      expect(h.subject()).toBeNull();
      expect(sentIntents().map((i) => i.kind)).toEqual(['pet', 'pet']);
    });

    it('strokes go to the dog in view, and the end of one begun in the room still ends it', async () => {
      const h = await close();
      h.stroke('dog-b', 'start');
      h.tap('dog-a');
      h.stroke('dog-b', 'move');
      h.stroke('dog-b', 'end');
      h.stroke('dog-a', 'start');
      h.stroke('dog-a', 'end');
      h.play(0.1);
      expect(sentIntents().filter((i) => i.kind === 'pet').map((i) => [i.dog, i.phase]))
        .toEqual([['dog-b', 'start'], ['dog-b', 'end'], ['dog-a', 'start'], ['dog-a', 'end']]);
    });

    it('everything beside the dog is the way back, and sends the dogs nowhere', async () => {
      const h = await close();
      h.view.pick = () => ({ kind: 'toy', toy: 'ball', at: { x: 0, z: 0 } });
      expect(h.target.pick(1, 1).kind).toBe('toy');
      h.tap('dog-a');
      // The wall and the window too: in the room a tap there says nothing at all.
      for (const under of [{ kind: 'none' }, { kind: 'toy', toy: 'ball', at: { x: 0, z: 0 } }, { kind: 'floor', at: { x: 0, z: 0 } }] as const) {
        h.view.pick = () => under;
        expect(h.target.pick(1, 1).kind).toBe('floor');
      }
      h.view.pick = () => ({ kind: 'dog', dog: 'dog-b', region: 'back', at: { x: 0, z: 0 } });
      expect(h.target.pick(1, 1)).toEqual({ kind: 'dog', dog: 'dog-b', region: 'back', at: { x: 0, z: 0 } });
      // A double tap on the way in is not a way out.
      h.play(0.2);
      h.beside();
      expect(h.subject()).toBe('dog-a');
      h.play(0.6);
      h.beside();
      expect(h.subject()).toBeNull();
      h.play(0.1);
      expect(sentIntents().some((i) => i.kind === 'tap-floor')).toBe(false);
      h.beside();
      h.play(0.1);
      expect(sentIntents().some((i) => i.kind === 'tap-floor')).toBe(true);
    });

    it('a tap on the other dog moves over to that one', async () => {
      const h = await close();
      h.tap('dog-a');
      h.play(1);
      h.tap('dog-b');
      expect(h.subject()).toBe('dog-b');
    });

    it('ends the visit for the dog too, whichever way the camera leaves', async () => {
      const h = await close();
      const visited = () => Object.values(h.game.dev.world().dogs).some((d) => (d as SimDog).mind.closeUntil !== undefined);
      for (const leave of [h.beside, () => h.game.actions.leaveCloseUp(), () => h.game.actions.tossToy('ball')]) {
        h.tap('dog-a');
        h.play(1);
        expect(visited()).toBe(true);
        leave();
        h.play(0.1);
        expect(h.subject()).toBeNull();
        expect(visited()).toBe(false);
        // Nor does a tap answered in the very same instant begin one.
        h.tap('dog-a');
        h.game.actions.leaveCloseUp();
        h.play(0.1);
        expect(visited()).toBe(false);
        h.play(12);
      }
    });

    it('moves the stay over with the view', async () => {
      const h = await close();
      const stays = () => ['dog-a', 'dog-b'].filter((id) => (h.game.dev.world().dogs[id] as SimDog).mind.closeUntil !== undefined);
      h.tap('dog-a');
      h.play(1);
      expect(stays()).toEqual(['dog-a']);
      h.tap('dog-b');
      h.play(0.1);
      expect(h.subject()).toBe('dog-b');
      expect(stays()).toEqual(['dog-b']);
    });

    it('a tap on the dog in view begins its stay again, and a stroke later still finds it there', async () => {
      const h = await close();
      const stay = () => ((h.game.dev.world().dogs['dog-a'] as SimDog).mind.closeUntil ?? 0) - h.game.dev.world().t;
      h.tap('dog-a');
      h.play(25);
      expect(stay()).toBeLessThan(0);
      h.tap('dog-a');
      h.play(0.1);
      expect(stay()).toBeGreaterThan(19);
      // Within a stay as well: what counts is the last touch.
      h.play(10);
      h.tap('dog-a');
      h.play(0.1);
      expect(stay()).toBeGreaterThan(19);
      h.play(15);
      vi.mocked(sim.stepWorld).mockClear();
      h.stroke('dog-a', 'start');
      h.play(0.1);
      expect(stay()).toBeGreaterThan(19);
      // The stay the tap began is still on, so the stroke alone renews it.
      expect(sentIntents().map((i) => i.kind)).toEqual(['pet']);
      expect(h.subject()).toBe('dog-a');
    });

    it('a second quick tap that lands on the other dog is no wish to move over', async () => {
      const h = await close();
      h.tap('dog-a');
      h.play(0.3);
      vi.mocked(sim.stepWorld).mockClear();
      h.tap('dog-b');
      h.play(0.1);
      expect(h.subject()).toBe('dog-a');
      expect(sentIntents()).toEqual([]);
      h.play(0.5);
      h.tap('dog-b');
      expect(h.subject()).toBe('dog-b');
    });

    it('asks for the stay again when a stroke begins there after the dog has gone on with its day', async () => {
      const h = await close();
      h.tap('dog-a');
      h.play(3);
      h.stroke('dog-a', 'start');
      h.stroke('dog-a', 'end');
      h.play(0.1);
      // Well within the stay: the touch itself keeps it going.
      expect(sentIntents().filter((i) => i.kind === 'attend')).toHaveLength(1);
      h.play(21);
      h.stroke('dog-a', 'start');
      h.play(0.1);
      expect(sentIntents().filter((i) => i.kind === 'attend')).toHaveLength(2);
      expect(sentIntents().slice(-2).map((i) => i.kind)).toEqual(['attend', 'pet']);
      // In the room a stroke never does.
      h.stroke('dog-a', 'end');
      h.beside();
      h.play(25);
      h.stroke('dog-a', 'start');
      h.play(0.1);
      expect(sentIntents().filter((i) => i.kind === 'attend')).toHaveLength(2);
    });

    it('the Pet key comes closer and gives its one slow stroke there', async () => {
      const h = await close();
      h.game.actions.pet('dog-b');
      expect(h.subject()).toBe('dog-b');
      h.play(1.6);
      expect(sentIntents().map((i) => 'phase' in i ? i.phase : i.kind)).toEqual(['attend', 'start', 'end']);
      expect(h.subject()).toBe('dog-b');
    });

    it('during a throw a tap is noticed and the camera stays with the toy', async () => {
      const h = await close(() => false);
      h.game.actions.tossToy('ball');
      expect(h.hud.value.tossViewActive).toBe(true);
      h.tap('dog-a');
      expect(h.subject()).toBeNull();
      h.play(0.05);
      expect(sentIntents().some((i) => i.kind === 'tap-dog')).toBe(true);
    });

    it('a throw asked for while close goes back first, and waits for the room to be drawn', async () => {
      let ready = false;
      const h = await close(() => ready);
      h.tap('dog-a');
      h.play(1);
      h.game.actions.tossToy('ball');
      expect(h.subject()).toBeNull();
      // Longer than a button toss waits for a resting camera in the room.
      h.play(TOSS_STILL_WAIT_MS / 1000 + 1);
      expect(sentIntents().some((i) => i.kind === 'toss-toy')).toBe(false);
      ready = true;
      h.play(0.1);
      expect(sentIntents().filter((i) => i.kind === 'toss-toy')).toHaveLength(1);
    });

    it('a toy can be lifted as soon as the close view has gone, while the room camera still follows the dogs', async () => {
      const h = await close(() => false);
      const done = vi.mocked(h.view.closeViewDone!);
      h.tap('dog-a');
      h.play(1);
      done.mockReturnValue(false);
      h.beside();
      h.play(0.5);
      const lift = vi.mocked(attachGestures).mock.calls.at(-1)![3]!.aiming!;
      const inHand = () => created[0]!.toyInHand!('ball');
      lift('ball');
      expect(inHand()).toBe(false);
      done.mockReturnValue(true);
      h.play(0.05);
      lift('ball');
      expect(inHand()).toBe(true);
    });

    it('with a button throw on its way a lift after Back waits for the view that throw is judged in', async () => {
      let ready = false;
      const h = await close(() => ready);
      const done = vi.mocked(h.view.closeViewDone!);
      h.tap('dog-a');
      h.play(1);
      h.beside();
      h.game.actions.tossToy('rope');
      done.mockReturnValue(true);
      h.play(0.5);
      const lift = vi.mocked(attachGestures).mock.calls.at(-1)![3]!.aiming!;
      lift('ball');
      expect(created[0]!.toyInHand!('ball')).toBe(false);
      ready = true;
      h.play(0.05);
      lift('ball');
      expect(created[0]!.toyInHand!('ball')).toBe(true);
    });

    it('waits with the phone held sideways or the page hidden, and is still there afterwards', async () => {
      const h = await close();
      h.tap('dog-a');
      h.play(1);
      const { t } = h.game.dev.world();
      h.game.setPaused(true);
      h.play(3);
      h.game.setPaused(false);
      expect(h.game.dev.world().t).toBe(t);
      h.play(0.1);
      expect(h.subject()).toBe('dog-a');
      expect(vi.mocked(h.view.render).mock.calls.at(-1)?.[3]).toBe('dog-a');
    });

    it('tells the view how the hand strokes, only while it is down', async () => {
      const h = await close();
      const seen = () => vi.mocked(h.view.render).mock.calls.at(-1)?.[4];
      h.tap('dog-a');
      h.play(0.1);
      expect(seen()).toBeUndefined();
      h.stroke('dog-a', 'start');
      h.play(0.1);
      expect(seen()).toEqual({ strokeSpeed: 80, source: 'pointer' });
      h.stroke('dog-a', 'end');
      h.play(0.1);
      expect(seen()).toBeUndefined();
      h.game.actions.pet('dog-a');
      h.play(0.1);
      expect(seen()?.source).toBe('key');
    });

    it('goes back when who is home changes, and when the graphics go away', async () => {
      const h = await close();
      h.tap('dog-a');
      h.game.actions.setWhoIsHome(['dog-b']);
      expect(h.subject()).toBeNull();
      h.tap('dog-b');
      expect(h.subject()).toBe('dog-b');
      created[0].contextLost?.();
      expect(h.subject()).toBeNull();
      expect(h.hud.value.phase).not.toBe('ready');
    });
  });

  it('keeps the room view and the Pet key with the room choice', async () => {
    setGateOverride('home.closeUp', 'room');
    const h = await harness({ devMode: true });
    h.game.actions.enterCloseUp('dog-a');
    h.game.actions.pet('dog-a');
    h.play(0.1);
    expect(h.hud.value.closeUp).toBeNull();
    h.game.actions.leaveCloseUp();
    h.play(1.6);
    expect(sentIntents().filter((intent) => intent.kind === 'pet').map((i) => i.phase)).toEqual(['start', 'end']);
    expect(sentIntents().some((i) => i.kind === 'attend')).toBe(false);
    expect(h.hud.value.closeUp).toBeNull();
  });

  it('binds a copy to its starting record and cancels an import when the player leaves and returns', async () => {
    vi.stubGlobal('indexedDB', undefined);
    const { game, session } = await harness();
    await session.selectPlayer('main', 'first');
    const copy = applyEvents(session.real.current(), [{ kind: 'care', dog: 'dog-a', what: 'meal' }], 1000);
    session.real.update(() => copy);
    const exporting = game.actions.exportSave();
    await session.selectPlayer('main', 'second');
    const blob = await exporting;
    expect(parseExportText(await blob.text())?.dogs['dog-a']?.meals).toBe(1);
    expect(session.real.current().dogs).toEqual({});
    let finish!: (text: string) => void;
    const file = new File(['copy'], 'copy.json');
    vi.spyOn(file, 'text').mockImplementation(() => new Promise<string>((resolve) => { finish = resolve; }));
    const importing = game.actions.importSave(file);
    await session.selectPlayer('main', 'first');
    await session.selectPlayer('main', 'second');
    finish(exportText(copy, 1000));
    await expect(importing).rejects.toThrow('selected save changed');
    expect(session.real.current().dogs).toEqual({});
  });
  it('shows the home with every dog at home, and each comes over to say hello', async () => {
    const h = await harness();
    expect(h.hud.value.phase).toBe('ready');
    expect(h.hud.value.dogs.map((d) => d.id)).toEqual(['dog-a', 'dog-b']);
    expect(h.audio.startMusic).toHaveBeenCalledTimes(1);
    const captions = new Set<string>();
    for (let i = 0; i < 40; i++) {
      h.play(0.25);
      if (h.hud.value.caption) captions.add(h.hud.value.caption);
    }
    expect(created[0].view.render).toHaveBeenCalled();
    expect([...captions].some((line) => /comes over to say hello/.test(line))).toBe(true);
  });

  it('lets the line for a toss with no clear spot be read: a passing moment never covers it at once', async () => {
    // The review of the toss fixes: only the last line of a step was kept, so another moment in the same
    // step (or the next) could cover "no clear spot" before anyone could read it.
    const h = await harness();
    h.play(0.5);
    const real = vi.mocked(sim.stepWorld).getMockImplementation() as typeof sim.stepWorld;
    const withEvents = (events: World['events']): void => {
      vi.mocked(sim.stepWorld).mockImplementationOnce((w, intents, ctx) => ({ ...real(w, intents, ctx), events }));
    };
    withEvents([{ kind: 'no-room', toy: 'ball' }, { kind: 'pickup', dog: 'dog-a', toy: 'rope' }]);
    h.play(0.2);
    expect(h.hud.value.caption).toBe('No clear spot for the ball just now.');
    withEvents([{ kind: 'drop', dog: 'dog-b', toy: 'rope' }]);
    h.play(1);
    expect(h.hud.value.caption).toBe('No clear spot for the ball just now.');
    // A little later, the next moment's line shows as ever.
    h.play(2);
    withEvents([{ kind: 'drop', dog: 'dog-b', toy: 'rope' }]);
    h.play(0.2);
    expect(h.hud.value.caption).toBe(`${PACKS[1].name} sets the rope toy down.`);
  });

  it('lets a line give way as the player tosses a toy: it never tells of a moment no longer on screen', async () => {
    // The round 3 toss audit: "hoping for a taste" stayed up while that dog chased a toy and while toys flew.
    const h = await harness();
    h.play(0.5);
    const real = vi.mocked(sim.stepWorld).getMockImplementation() as typeof sim.stepWorld;
    vi.mocked(sim.stepWorld).mockImplementationOnce((w, intents, ctx) => ({ ...real(w, intents, ctx), events: [{ kind: 'habit', dog: 'dog-b', habit: 'begging' }] }));
    h.play(0.2);
    expect(h.hud.value.caption).toBe(`${PACKS[1].name} is hoping for a taste.`);
    h.game.actions.tossToy('ball');
    expect(h.hud.value.caption).toBeNull();
  });

  it.each([false, true])('applies the wording choice to visible captions according to dev mode %s', async (devMode) => {
    setGateOverride('captions.variety', 'varied');
    const h = await harness({ devMode });
    h.play(0.5);
    const real = vi.mocked(sim.stepWorld).getMockImplementation() as typeof sim.stepWorld;
    const queue = (event: World['events'][number]) => {
      vi.mocked(sim.stepWorld).mockImplementationOnce((w, intents, ctx) => ({ ...real(w, intents, ctx), events: [event] }));
    };
    const show = (event: World['events'][number], seconds = 0.2) => {
      queue(event);
      h.play(seconds);
      return h.hud.value.caption;
    };
    const pickup = { kind: 'pickup', dog: 'dog-a', toy: 'ball' } as const;
    const refill = { kind: 'water-served' } as const;
    const today = `${PACKS[0].name} picks up the ball.`;
    // Two steps before one draw. The refill replaces the pickup before it can be read.
    queue(pickup);
    queue(refill);
    h.play(0.2, 50);
    expect(h.hud.value.caption).toBe('Fresh water is in the bowl.');
    // The next pickup arrives during the hold. The first visible one still gets today's words.
    expect(show(pickup, 2.5)).toBe('Fresh water is in the bowl.');
    expect(show(pickup)).toBe(today);
    expect(show(pickup)).toBe(today);
    show({ kind: 'drop', dog: 'dog-a', toy: 'ball' });
    expect(show(pickup)).toBe(devMode ? `${PACKS[0].name} scoops up the ball.` : today);
    // A fresh visit starts with today's line again, even in the same view.
    h.game.actions.setWhoIsHome(['dog-a']);
    h.play(0.2);
    expect(show(pickup)).toBe(today);
  });

  it.each([false, true])('keeps the familiar Care line on a fresh opening with dev mode %s', async (devMode) => {
    setGateOverride('captions.variety', 'varied');
    const subject = fakePack('dog-b', 'food-lover', { habits: [{ kind: 'begging' }] });
    const h = await harness({ devMode }, { packs: [PACKS[0], subject] });
    h.play(8);
    const openCare = () => {
      h.game.actions.careOpened();
      h.play(0.2);
      return h.hud.value.caption;
    };
    const today = en.captions.habits.begging(subject.name);
    expect(openCare()).toBe(today);
    // Reopening Care within the same routine creates no new event.
    h.play(6);
    expect(openCare()).toBeNull();
    h.game.actions.call(subject.id);
    h.play(6);
    expect(openCare()).toBe(today);
  });

  it('keeps the same Care words for every gaze and lets the next drink take its turn', async () => {
    setGateOverride('captions.variety', 'varied');
    const h = await harness({ devMode: true });
    h.play(0.5);
    const real = vi.mocked(sim.stepWorld).getMockImplementation() as typeof sim.stepWorld;
    const subject = PACKS[1];
    const care = { kind: 'habit', dog: subject.id, habit: 'begging' } as const;
    const drink = { kind: 'drink', dog: subject.id } as const;
    const drinks = [en.captions.drink(subject.name), ...en.captionAlternatives.drink(subject.name)];
    // The gaze can be the player even when the drawn head follows the path.
    const targets = ['player', null, { x: 0, z: 1 }, { toy: 'ball' }, 'player'] as const;
    for (const [i, lookAt] of targets.entries()) {
      for (const event of [care, drink]) {
        let first = true;
        vi.mocked(sim.stepWorld).withImplementation((...args) => {
          const next = real(...args);
          const events = first ? [event] : [];
          first = false;
          return { ...next, events, dogs: { ...next.dogs, [subject.id]: { ...next.dogs[subject.id], lookAt } } };
        }, () => h.play(0.2));
        expect(h.game.dev.world().dogs[subject.id].lookAt).toEqual(lookAt);
        expect(h.hud.value.caption).toBe(event === care ? en.captions.habits.begging(subject.name) : drinks[i % drinks.length]);
      }
    }
  });

  it('keeps the keyboard stroke readable through a nearby toy pickup', async () => {
    const h = await harness();
    h.play(0.5);
    const real = vi.mocked(sim.stepWorld).getMockImplementation() as typeof sim.stepWorld;
    const withPickup = (): void => {
      vi.mocked(sim.stepWorld).mockImplementationOnce((w, intents, ctx) => {
        const step = real(w, intents, ctx);
        return { ...step, events: [...step.events, { kind: 'pickup', dog: 'dog-b', toy: 'rope' }] };
      });
    };
    h.game.actions.pet('dog-a');
    withPickup();
    h.play(0.2);
    const line = `${PACKS[0].name} settles in for a back scratch.`;
    expect(h.hud.value.caption).toBe(line);
    withPickup();
    h.play(1);
    expect(h.hud.value.caption).toBe(line);
    expect(h.hud.value.careMoments).toBe(1);
    h.game.actions.pet('dog-b');
    h.play(0.2);
    expect(h.hud.value.caption).toBe(`${PACKS[1].name} settles in for a back scratch.`);
    h.play(2);
    withPickup();
    h.play(0.2);
    expect(h.hud.value.caption).toBe(`${PACKS[1].name} picks up the rope toy.`);
  });

  it.each([
    ['off', 'off'], ['on', 'off'], ['off', 'on'],
  ] as const)('has no shop reading and declines a purchase with the wallet %s and the shop %s', async (wallet, value) => {
    setGateOverride('economy.wallet', wallet);
    setGateOverride('economy.shop', value);
    const { game, hud, session, play } = await harness({ devMode: true });
    play(0.5);
    const before = hud.peek();
    const store = session.active();
    const saved = store.current();
    const update = vi.spyOn(store, 'update');
    expect(before.shop).toBeUndefined();
    expect(game.actions.buyPiece({ id: 'linen-box', price: 4, owned: 0, visit: 1 })).toBe(false);
    expect(update).not.toHaveBeenCalled();
    expect(store.current()).toBe(saved);
    expect(hud.peek()).toBe(before);
    expect('shop' in hud.peek() && hud.peek().shop !== undefined).toBe(false);
  });

  describe('with the wallet and the shop on', () => {
    beforeEach(() => {
      setGateOverride('economy.wallet', 'on');
      setGateOverride('economy.shop', 'on');
    });
    const offerNow = (h: Harness, id: 'linen-box' | 'low-shelf' = 'linen-box') => {
      const { visit, owned } = h.hud.peek().shop!;
      return { visit, id, price: PIECES[id].price, owned: owned[id] };
    };

    it('shows the figure, takes one piece and says where it is, with no tray while arranging is off', async () => {
      const h = await harness({ devMode: true });
      expect(h.hud.peek().shop).toMatchObject({ balance: 10, owned: { 'linen-box': 0 } });
      const offer = offerNow(h);
      expect(h.game.actions.buyPiece(offer)).toBe(true);
      // The sheet closes first. The line follows on the next frame.
      expect(h.hud.peek().caption).toBeNull();
      expect(h.game.actions.buyPiece(offer)).toBe(false);
      h.play(0.1);
      expect(h.hud.peek().caption).toBe(en.shop.inStorage(en.items['linen-box']));
      expect(h.hud.peek().shop).toMatchObject({ balance: 6, owned: { 'linen-box': 1 } });
      expect(h.game.actions.buyPiece(offerNow(h, 'low-shelf'))).toBe(false);
      expect(h.hud.peek().arranging).toBeUndefined();
      expect(h.session.active().current()).toMatchObject({ owned: { 'linen-box': { count: 1, paid: 4 } } });
      expect(h.hud.peek().careMoments).toBe(0);
    });

    it('says the piece is in storage only once the device holds it', async () => {
      const store = await openSaveStore('main', writer);
      const h = await harness({ devMode: true }, { store });
      const line = en.shop.inStorage(en.items['linen-box']);
      expect(h.game.actions.buyPiece(offerNow(h))).toBe(true);
      // Frames go on while the write is under way. A page closed here could still open without the piece.
      h.play(1);
      expect(store.hasUnsavedChanges.peek()).toBe(true);
      expect(h.hud.peek().caption).not.toBe(line);
      expect(h.hud.peek().shop).toMatchObject({ balance: 6, owned: { 'linen-box': 1 } });
      expect((await store.flushDurable()).ok).toBe(true);
      h.play(0.1);
      expect(h.hud.peek().caption).toBe(line);
      expect((await openSaveStore('main', writer)).current()).toMatchObject({ owned: { 'linen-box': { count: 1, paid: 4 } } });
    });

    it('fills in the figures by itself when the first read of the device ends late', async () => {
      const earlier = await openSaveStore('main', writer);
      earlier.update((save) => addPiece(save, 'linen-box', 4, 1_000));
      expect((await earlier.flushDurable()).ok).toBe(true);
      let open!: () => void;
      const late = new Promise<void>((resolve) => { open = resolve; });
      const store = await openSaveStore('main', {
        ...writer, openTimeoutMs: 1, connect: (closed) => late.then(() => connectSaveDb(closed)),
      });
      const h = await harness({ devMode: true }, { store });
      h.play(0.3);
      // No figure yet, so the sheet says so and sells nothing.
      expect(h.hud.peek().shop!.balance).toBeNull();
      expect(h.game.actions.buyPiece(offerNow(h))).toBe(false);
      open();
      await vi.waitFor(() => expect(store.status.peek()).toBe('saved'));
      h.play(0.2);
      expect(h.hud.peek().shop).toMatchObject({ balance: 6, owned: { 'linen-box': 1 } });
    });

    it('leaves the line out when the home has started again before the write ends', async () => {
      const store = await openSaveStore('main', writer);
      const h = await harness({ devMode: true }, { store });
      expect(h.game.actions.buyPiece(offerNow(h))).toBe(true);
      h.game.actions.retryLoad();
      await store.flushDurable();
      await vi.waitFor(() => expect(h.hud.peek().phase).toBe('ready'));
      h.play(0.1);
      expect(h.hud.peek().caption).not.toBe(en.shop.inStorage(en.items['linen-box']));
      expect(h.hud.peek().shop).toMatchObject({ owned: { 'linen-box': 1 } });
    });

    describe('the storage line belongs to the visit the piece was bought in', () => {
      const line = en.shop.inStorage(en.items['linen-box']);
      /** Every write is taken back until this is let go, as an interrupted device would. */
      function interruptWrites(record = '') {
        const original = IDBObjectStore.prototype.put;
        return vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, value, at) {
          const request = original.call(this, value, at);
          if (String(at).startsWith(record)) {
            request.addEventListener('success', () => { try { this.transaction.abort(); } catch { /* Already over. */ } });
          }
          return request;
        });
      }
      const changes = {
        'another player': (h: Harness) => h.session.selectPlayer('main', 'one'),
        'the same player again': async (h: Harness) => {
          const away = h.session.selectPlayer('main', 'one');
          await Promise.all([away, h.session.selectPlayer('main', null)]);
        },
        'a sandbox': async (h: Harness) => h.session.enterSandbox(),
      };

      it.each(['under way', 'waiting for its retry'].flatMap((write) => Object.keys(changes).map((change) => [write, change] as const)))(
        'stays quiet with the write %s after a change to %s', async (write, change) => {
          vi.spyOn(console, 'warn').mockImplementation(() => undefined);
          const store = await openSaveStore('main', writer);
          const h = await harness({ devMode: true }, { store });
          const put = write === 'under way' ? null : interruptWrites();
          expect(h.game.actions.buyPiece(offerNow(h))).toBe(true);
          if (put) {
            await vi.waitFor(() => expect(store.writeFailed.peek()).toBe(true));
            h.play(0.2);
            expect(h.hud.peek().caption).not.toBe(line);
            put.mockRestore();
          }
          const changed = changes[change as keyof typeof changes](h);
          const lines: (string | null)[] = [];
          for (let i = 0; i < 40 && (i < 5 || store.hasUnsavedChanges.peek()); i++) {
            h.play(0.1);
            lines.push(h.hud.peek().caption);
            await new Promise((resolve) => setTimeout(resolve, 0));
          }
          await changed;
          expect((await store.flushDurable()).ok).toBe(true);
          h.play(0.3);
          expect([...lines, h.hud.peek().caption]).not.toContain(line);
          // The piece itself is safe in the record it was bought for.
          expect(store.current()).toMatchObject({ owned: { 'linen-box': { count: 1, paid: 4 } } });
        },
      );

      it('keeps the line of the player at home when an earlier write ends just then', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        const store = await openSaveStore('main', writer);
        const h = await harness({ devMode: true }, { store });
        const put = interruptWrites('main:guest:');
        expect(h.game.actions.buyPiece(offerNow(h))).toBe(true);
        await vi.waitFor(() => expect(store.writeFailed.peek()).toBe(true));
        await h.session.selectPlayer('main', 'one');
        h.play(0.2);
        expect(h.game.actions.buyPiece(offerNow(h, 'low-shelf'))).toBe(true);
        expect((await h.session.real.flushDurable()).ok).toBe(true);
        put.mockRestore();
        expect(await store.retryStorage()).toBe(true);
        h.play(0.2);
        expect(h.hud.peek().caption).toBe(en.shop.inStorage(en.items['low-shelf']));
        expect(h.hud.peek().shop).toMatchObject({ balance: 2, owned: { 'linen-box': 0, 'low-shelf': 1 } });
      });

      it('goes when the player changes while it is on screen', async () => {
        const store = await openSaveStore('main', writer);
        const h = await harness({ devMode: true }, { store });
        expect(h.game.actions.buyPiece(offerNow(h))).toBe(true);
        expect((await store.flushDurable()).ok).toBe(true);
        h.play(0.2);
        expect(h.hud.peek().caption).toBe(line);
        await h.session.selectPlayer('main', 'one');
        h.play(0.2);
        expect(h.hud.peek().caption).not.toBe(line);
        expect(h.hud.peek().shop).toMatchObject({ balance: 10, owned: { 'linen-box': 0 } });
      });

      it('comes at once with a retry in line, and not again when the retry stores the piece', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        const store = await openSaveStore('main', writer);
        const h = await harness({ devMode: true }, { store });
        const put = interruptWrites();
        store.update((save) => applyEvents(save, [{ kind: 'care', dog: 'dog-a', what: 'meal' }], 1_000));
        await vi.waitFor(() => expect(store.writeFailed.peek()).toBe(true));
        expect(h.game.actions.buyPiece(offerNow(h))).toBe(true);
        h.play(0.2);
        expect(h.hud.peek().caption).toBe(line);
        h.play(6);
        expect(h.hud.peek().caption).not.toBe(line);
        put.mockRestore();
        expect(await store.retryStorage()).toBe(true);
        h.play(0.2);
        expect(h.hud.peek().caption).not.toBe(line);
      });

      it.each(['held sideways', 'hidden'])('keeps its full time for a player whose page was %s', async (how) => {
        const store = await openSaveStore('main', writer);
        const h = await harness({ devMode: true }, { store });
        const away = (on: boolean) => {
          if (how === 'hidden') Object.defineProperty(document, 'hidden', { configurable: true, get: () => on });
          else h.game.setPaused(on);
        };
        try {
          expect(h.game.actions.buyPiece(offerNow(h))).toBe(true);
          away(true);
          expect((await store.flushDurable()).ok).toBe(true);
          h.game.progressArrived();
          h.play(10);
          expect(h.hud.peek().caption).not.toBe(line);
          away(false);
          h.play(0.3);
          expect(h.hud.peek().caption).toBe(line);
          h.play(2);
          expect(h.hud.peek().caption).toBe(line);
          h.play(4);
          expect(h.hud.peek().caption).not.toBe(line);
        } finally {
          Reflect.deleteProperty(document, 'hidden');
        }
      });
    });

    describe('and arranging on, a bought piece comes to hand (home.arrange)', () => {
      const line = en.shop.inStorage(en.items['linen-box']);
      const inHand = { piece: 'linen-box', copy: 1, inRoom: false };
      /** The way in, and the tray. */
      const room = (h: Harness) => {
        const { canArrange = false, arranging = null } = h.hud.peek();
        return { canArrange, arranging };
      };
      beforeEach(() => setGateOverride('home.arrange', 'on'));
      /** Every caption drawn while `seconds` pass and the device catches up. */
      async function lines(h: Harness, seconds = 1) {
        const seen: (string | null)[] = [];
        for (let t = 0; t < seconds; t += 0.1) {
          h.play(0.1);
          seen.push(h.hud.peek().caption);
          await new Promise((resolve) => setTimeout(resolve, 0));
        }
        return seen;
      }

      it('opens the tray with it once the sheet has closed, and the piece is kept where it is set down', async () => {
        const store = await openSaveStore('main', writer);
        const h = await harness({ devMode: true }, { store });
        h.play(0.2);
        expect(room(h).canArrange).toBe(false);
        const offer = offerNow(h);
        expect(h.game.actions.buyPiece(offer)).toBe(true);
        // The sheet closes on this answer. The tray waits for the next frame, so focus and the live region are the home's again.
        expect(room(h).arranging).toBeNull();
        h.play(0.02);
        expect(room(h).arranging).toMatchObject({ held: { ...inHand, place: { number: 1 } }, note: null });
        expect(h.game.actions.buyPiece(offer)).toBe(false);
        // The tray says where it is. The storage line stays quiet, also once the device holds the piece.
        expect(await lines(h)).not.toContain(line);
        expect((await store.flushDurable()).ok).toBe(true);
        expect(await lines(h)).not.toContain(line);
        h.game.actions.arrange({ kind: 'place' });
        h.game.actions.arrange({ kind: 'done' });
        const { placed } = savedRoom(store.current());
        expect(placed).toEqual([expect.objectContaining({ piece: 'linen-box', copy: 1 })]);
        expect(await lines(h)).not.toContain(line);
        // Opened once for one purchase.
        expect(room(h).arranging).toBeNull();
        expect((await store.flushDurable()).ok).toBe(true);
        expect(savedRoom((await openSaveStore('main', writer)).current())).toEqual({ placed, owned: { 'linen-box': { count: 1, paid: 4 } } });
      });

      it('leaves it in storage, with nothing more said, for a player who puts the tray away', async () => {
        const h = await harness({ devMode: true });
        h.game.actions.buyPiece(offerNow(h));
        h.play(0.02);
        h.game.actions.arrange({ kind: 'let-be' });
        expect(room(h).arranging).toMatchObject({ held: null, stored: [{ item: 'linen-box', count: 1 }] });
        h.game.actions.arrange({ kind: 'done' });
        expect(await lines(h)).not.toContain(line);
        expect(room(h)).toEqual({ arranging: null, canArrange: true });
      });

      it('says it is in storage when it cannot come out just now', async () => {
        const h = await harness({ devMode: true });
        const [dog] = h.game.dev.world().order as [string];
        const w = h.game.dev.world().dogs as Record<string, DogState>;
        w[dog] = { ...w[dog]!, pos: { x: 1.05, z: 0.8 }, posture: 'nap', posturePhase: 'hold' };
        // A room from another device waits for a dog to step aside, so there is no arranging meanwhile.
        const shelf = { piece: 'low-shelf', copy: 1, cell: { x: 3, z: 3 }, turns: 0 } as const;
        const store = h.session.active();
        store.joinCopy(arrangeRoom({ ...withWallet(store.current()), owned: { 'low-shelf': { count: 1, paid: 4 } } }, [shelf], Date.now() + 60_000));
        h.play(0.2);
        expect(room(h).canArrange).toBe(false);
        expect(h.game.actions.buyPiece(offerNow(h))).toBe(true);
        h.play(0.2);
        expect(room(h).arranging).toBeNull();
        expect(h.hud.peek().caption).toBe(line);
      });

      it('opens nothing for an offer from an earlier visit', async () => {
        const h = await harness({ devMode: true });
        const offer = offerNow(h);
        await h.session.selectPlayer('main', 'one');
        expect(h.game.actions.buyPiece(offer)).toBe(false);
        expect(await lines(h)).not.toContain(line);
        expect(room(h)).toEqual({ arranging: null, canArrange: false });
      });

      it.each(['one', 'the same player again', 'a sandbox'])('opens nothing in a visit that began just after the purchase: %s', async (next) => {
        const store = await openSaveStore('main', writer);
        const h = await harness({ devMode: true }, { store });
        // Both have a piece of their own, so the way in alone would not hold it back.
        await h.session.selectPlayer('main', 'one');
        h.session.active().update((save) => addPiece(save, 'low-shelf', 4, 1_000));
        await h.session.selectPlayer('main', null);
        h.play(0.2);
        expect(h.game.actions.buyPiece(offerNow(h))).toBe(true);
        if (next === 'a sandbox') h.session.enterSandbox();
        else await Promise.all([h.session.selectPlayer('main', 'one'), ...(next === 'one' ? [] : [h.session.selectPlayer('main', null)])]);
        expect(await lines(h)).not.toContain(line);
        expect(room(h)).toEqual({ arranging: null, canArrange: true });
      });

      it('and nothing in a home that has started again', async () => {
        const h = await harness({ devMode: true });
        h.game.actions.buyPiece(offerNow(h));
        h.game.actions.retryLoad();
        await vi.waitFor(() => expect(h.hud.peek().phase).toBe('ready'));
        expect(await lines(h)).not.toContain(line);
        expect(room(h)).toEqual({ arranging: null, canArrange: true });
      });

      it('waits for a page held sideways, then opens', async () => {
        const h = await harness({ devMode: true });
        h.game.actions.buyPiece(offerNow(h));
        h.game.setPaused(true);
        h.game.progressArrived();
        h.play(3);
        expect(room(h).arranging).toBeNull();
        h.game.setPaused(false);
        expect(await lines(h, 0.3)).not.toContain(line);
        expect(room(h).arranging?.held).toMatchObject(inHand);
      });
    });

    it('opens everyone up awake in the wider room, whoever slept in a bed of the usual one, with the welcome dollars', async () => {
      const visit = async (defaults: Parameters<typeof useSetDefaults>[0]) => {
        useSetDefaults(defaults);
        const store = await openSaveStore('main', writer);
        const h = await harness({}, { store, arrangement: () => savedRoom(store.current()) });
        h.play(0.1);
        return { h, store, layout: vi.mocked(sim.stepWorld).mock.calls.at(-1)![2].layout };
      };
      // December's home as the player closed it: a dog asleep in the far bed.
      const before = await visit({});
      before.store.update((save) => applyEvents(save, [{ kind: 'care', dog: 'dog-a', what: 'pet' }], 1_000));
      expect((await before.store.flushDurable()).ok).toBe(true);
      const bed = before.layout.spots['bed-2']!;
      const real = vi.mocked(sim.stepWorld).getMockImplementation() as typeof sim.stepWorld;
      vi.mocked(sim.stepWorld).mockImplementationOnce((w, intents, ctx) => {
        const next = real(w, intents, ctx), dog = next.dogs['dog-a']!;
        return { ...next, dogs: { ...next.dogs, 'dog-a': { ...dog, pos: { x: bed.x, z: bed.z }, posture: 'lie', mood: 'sleepy' } } };
      });
      before.h.play(0.05);

      // The update loads the page again. Only the save comes along, and it knows nothing of a pose or a place.
      const after = await visit(RELEASE_SET);
      expect(after.h.hud.peek().shop).toMatchObject({ balance: 10 });
      expect(after.layout.roomHalfWidth).toBe(2);
      expect(after.store.current()).toMatchObject({ schema: 1, dogs: { 'dog-a': { pets: 1 } } });
      for (const dog of Object.values(after.h.game.dev.world().dogs)) {
        expect(dog!.posture).toBe('stand');
        expect(Math.abs(dog!.pos.x)).toBeLessThan(after.layout.roomHalfWidth);
      }
      after.h.play(3);
      for (const dog of Object.values(after.h.game.dev.world().dogs)) expect(dog!.posture).not.toBe('lie');
    });

    it('keeps what is earned, bought and placed through a visit without it, for the January set to show again', async () => {
      const at = async (set: boolean) => {
        expect(applyChoices(set ? RELEASE_SET : {})).toBe(true);
        const store = await openSaveStore('main', writer);
        const h = await harness({ devMode: true }, { store, arrangement: () => savedRoom(store.current()) });
        h.play(0.2);
        return { h, store };
      };
      const care = (count: number) => (save: Save) => applyEvents(save, Array(count).fill({ kind: 'care', dog: 'dog-a', what: 'meal' }), 1_000);
      const first = await at(true);
      first.store.update((save) => earn(care(3)(save), ['meal', 'meal', 'meal'], 1_000));
      first.h.play(0.2);
      expect(first.h.game.actions.buyPiece(offerNow(first.h, 'low-shelf'))).toBe(true);
      first.h.play(0.2);
      first.h.game.actions.arrange({ kind: 'place' });
      const { shop } = first.h.hud.peek(), room = vi.mocked(sim.stepWorld).mock.calls.at(-1)![2].layout;
      expect(room.roomHalfWidth).toBe(2);
      const { placed } = savedRoom(first.store.current());
      expect(placed).toHaveLength(1);
      expect((await first.store.flushDurable()).ok).toBe(true);

      // Back to today: no shop, no tray, the usual room, and care still counts.
      const today = await at(false);
      expect(today.h.hud.peek().shop).toBeUndefined();
      expect(today.h.hud.peek().canArrange).toBeUndefined();
      today.h.play(0.1);
      const { layout } = vi.mocked(sim.stepWorld).mock.calls.at(-1)![2];
      expect([layout.roomHalfWidth, layout.placed]).toEqual([1.7, undefined]);
      today.store.update(care(2));
      expect((await today.store.flushDurable()).ok).toBe(true);
      expect(savedRoom(today.store.current())).toEqual({ placed, owned: { 'low-shelf': { count: 1, paid: PIECES['low-shelf'].price } } });

      const again = await at(true);
      expect(again.h.hud.peek().shop).toMatchObject({ balance: shop!.balance, owned: { 'low-shelf': 1 } });
      expect(again.store.current().dogs['dog-a']!.meals).toBe(5);
      again.h.play(0.1);
      expect(vi.mocked(sim.stepWorld).mock.calls.at(-1)![2].layout.placed).toEqual(placed);
    });

    it('reads the figures again at once after an offer from an earlier visit', async () => {
      const h = await harness({ devMode: true });
      const offer = offerNow(h);
      await h.session.selectPlayer('main', 'one');
      expect(h.game.actions.buyPiece(offer)).toBe(false);
      expect(h.hud.peek().shop!.visit).not.toBe(offer.visit);
      expect(h.game.actions.buyPiece(offerNow(h))).toBe(true);
    });

    it('takes nothing while the home is not on screen, and clears the reading if a switch goes off', async () => {
      const h = await harness({ devMode: true });
      const offer = offerNow(h);
      setGateOverride('economy.shop', 'off');
      h.game.actions.retryLoad();
      expect(h.hud.peek()).toMatchObject({ phase: 'loading', shop: null });
      expect(h.game.actions.buyPiece(offer)).toBe(false);
      await vi.waitFor(() => expect(h.hud.peek().phase).toBe('ready'));
      h.play(0.3);
      expect(h.hud.peek().shop).toBeNull();
      expect(h.game.actions.buyPiece(offer)).toBe(false);
      expect(h.session.active().current().schema).toBe(1);
    });
  });

  it('keeps the first shape when earning is off and still records progress', async () => {
    setGateOverride('economy.wallet', 'off');
    const h = await harness({ devMode: true });
    h.game.actions.pet('dog-a');
    h.play(1);
    const before = h.session.real.current();
    expect(before.schema).toBe(1);
    expect(before).not.toHaveProperty('earned');
    expect(before.dogs['dog-a'].pets).toBe(1);
    h.game.dev.enterSandbox();
    h.game.dev.tryWalletMeal();
    expect(h.game.dev.sandboxWallet()).toBeNull();
    expect(h.session.active().current()).toEqual(before);
    expect(h.session.real.current()).toBe(before);
  });

  it('keeps solo play out of the wallet, then earns once for each player action', async () => {
    setGateOverride('economy.wallet', 'on');
    const h = await harness({ devMode: true });
    h.play(90);
    expect(bond(h.session, 'real')).toBeGreaterThan(0);
    expect(h.session.real.current().schema).toBe(1);
    h.game.actions.pet('dog-a');
    h.game.actions.pet('dog-a');
    h.play(1);
    expect(h.session.real.current()).toMatchObject({ schema: 2, earned: 1 });
    h.game.actions.serveFood('salmon');
    h.play(20);
    expect(h.session.real.current()).toMatchObject({ earned: 2 });
    expect(h.hud.value.careMoments).toBe(2);
    expect(h.hud.value).not.toHaveProperty('earned');
    expect(h.hud.value).not.toHaveProperty('wallet');
  });

  it('waits for active steps across a pause and a fresh room while keeping the strokes', async () => {
    setGateOverride('economy.wallet', 'on');
    const h = await harness({ devMode: true });
    h.game.actions.pet('dog-a');
    h.play(1.5);
    h.game.setPaused(true);
    h.play(90);
    h.game.setPaused(false);
    h.game.actions.setWhoIsHome(['dog-a']);
    h.game.actions.pet('dog-a');
    h.play(1.5);
    expect(h.session.real.current()).toMatchObject({ earned: 1, dogs: { 'dog-a': { pets: 2 } } });
    h.play(18);
    h.game.actions.pet('dog-a');
    h.play(1.5);
    expect(h.session.real.current()).toMatchObject({ earned: 2, dogs: { 'dog-a': { pets: 3 } } });
  });

  it('keeps the sample held after a sandbox starts during the player read', async () => {
    setGateOverride('economy.wallet', 'on');
    const h = await harness({ devMode: true });
    const read = h.session.selectPlayer('main', 'player-a');
    expect(h.session.real.status.peek()).toBe('opening');
    h.game.dev.enterSandbox();
    h.game.dev.tryWalletMeal();
    expect(h.game.dev.sandboxWallet()).toBeNull();
    await read;
    expect(h.session.real.walletBalance()).toBe(10);
    h.game.dev.tryWalletMeal();
    expect(h.session.active().current().schema).toBe(1);
    expect(h.game.dev.sandboxWallet()).toBeNull();
    h.game.dev.resetSandbox();
    h.game.dev.tryWalletMeal();
    expect(h.game.dev.sandboxWallet()).toEqual({ earned: 1, available: 11 });
    expect(h.session.real.walletBalance()).toBe(10);
  });

  it('holds the sample from an interrupted source until a reset after its first complete read', async () => {
    vi.stubGlobal('indexedDB', undefined);
    setGateOverride('economy.wallet', 'on');
    const h = await harness({ devMode: true });
    await h.session.selectPlayer('main', 'player-a');
    expect(h.session.real.unavailableReason.peek()).toBe('unavailable');
    h.game.dev.enterSandbox();
    h.game.dev.tryWalletMeal();
    expect(h.game.dev.sandboxWallet()).toBeNull();
    vi.stubGlobal('indexedDB', new IDBFactory());
    expect(await h.session.real.retryStorage()).toBe(true);
    expect(h.session.real.walletBalance()).toBe(10);
    h.game.dev.tryWalletMeal();
    expect(h.session.active().current().schema).toBe(1);
    expect(h.game.dev.sandboxWallet()).toBeNull();
    h.game.dev.resetSandbox();
    h.game.dev.tryWalletMeal();
    expect(h.game.dev.sandboxWallet()).toEqual({ earned: 1, available: 11 });
    expect(h.session.real.walletBalance()).toBe(10);
  });

  it('keeps the sample and its figure out of a sandbox held by the real record', async () => {
    setGateOverride('economy.wallet', 'on');
    const h = await harness({ devMode: true });
    await h.session.selectPlayer('main', 'player-a');
    const source = h.session.real;
    h.game.dev.enterSandbox();
    expect(h.game.dev.sandboxWallet()?.available).toBe(10);
    const before = h.session.active().current();
    const read = vi.spyOn(source, 'walletBalance').mockReturnValue(null);
    try {
      expect(h.session.active().walletBalance()).toBeNull();
      expect(h.game.dev.sandboxWallet()).toBeNull();
      expect(h.game.dev.tryWalletMeal()).toBe(false);
      expect(h.session.active().current()).toBe(before);
      h.game.actions.pet('dog-a');
      h.play(1);
      expect(h.session.active().current()).toMatchObject({ schema: 1, dogs: { 'dog-a': { pets: 1 } } });
      expect(h.game.dev.sandboxWallet()).toBeNull();
    } finally {
      read.mockRestore();
    }
  });

  it('keeps the sample wallet action in the active sandbox only', async () => {
    setGateOverride('economy.wallet', 'on');
    const h = await harness({ devMode: true });
    await h.session.selectPlayer('main', 'player-a');
    const real = h.session.real.current();
    expect(h.game.dev.sandboxWallet()).toBeNull();
    h.game.dev.tryWalletMeal();
    expect(h.session.inSandbox()).toBe(false);
    expect(h.session.real.current()).toBe(real);
    h.game.dev.enterSandbox();
    const before = h.game.dev.sandboxWallet();
    expect(before?.earned).toBe(0);
    expect(h.game.dev.tryWalletMeal()).toBe(true);
    expect(h.game.dev.sandboxWallet()).toEqual({ earned: 1, available: before!.available + 1 });
    expect(h.session.active().current().dogs).toEqual(real.dogs);
    expect(h.session.real.current()).toBe(real);
    expect(h.hud.value.careMoments).toBe(0);
    h.game.dev.resetSandbox();
    expect(h.game.dev.sandboxWallet()).toEqual(before);
  });

  it('counts care in the save as it happens', async () => {
    const h = await harness();
    h.game.actions.serveFood('salmon');
    for (let i = 0; i < 24 && bond(h.session, 'real') === 0; i++) h.play(5);
    expect(bond(h.session, 'real')).toBeGreaterThan(0);
  });

  it('saves solo play while the offer waits for care the player starts', async () => {
    const h = await harness();
    // The two dogs each play during this visit, without a single throw.
    h.play(90);
    expect(bond(h.session, 'real')).toBeGreaterThan(0);
    expect(h.hud.value.careMoments).toBe(0);
    h.game.actions.pet('dog-a');
    h.game.actions.pet('dog-a');
    h.play(1);
    expect(h.hud.value.careMoments).toBe(1);
    h.game.actions.serveFood('salmon');
    h.play(0.1);
    expect(h.hud.value.careMoments).toBe(1);
    h.play(20);
    expect(h.hud.value.careMoments).toBe(2);
  });

  it('counts a throw when play finishes, once for that throw', async () => {
    const h = await harness();
    h.play(5);
    h.game.actions.tossToy('ball');
    h.play(0.5);
    expect(h.hud.value.careMoments).toBe(0);
    h.play(20);
    expect(h.hud.value.careMoments).toBe(1);
    expect(bond(h.session, 'real')).toBeGreaterThan(0);
  });

  it('never counts care moments from a dev skip ahead', async () => {
    const h = await harness();
    h.game.actions.serveFood('salmon');
    h.play(0.05);
    // (Four minutes, in several chunks of the skip: long enough that a dog has eaten by then in this seeded
    // session, whenever in it the meal comes.)
    const from = h.game.dev.world().t;
    h.game.dev.skipSeconds(240);
    await vi.waitFor(() => expect(h.game.dev.world().t).toBeGreaterThanOrEqual(from + 239.9), { timeout: 20_000 });
    expect(bond(h.session, 'active')).toBeGreaterThan(0);
    expect(h.hud.value.careMoments).toBe(0);
  });

  it('dresses each dog again and redraws the HUD when progress arrives from elsewhere', async () => {
    const h = await harness();
    const setOutfit = vi.mocked(created[0].view.setOutfit);
    setOutfit.mockClear();
    h.session.real.update((s) => ({
      ...s,
      dogs: { ...s.dogs, 'dog-a': { bond: 1, meals: 0, drinks: 0, pets: 0, plays: 0, outfit: 'none', outfitChosenAt: 5 } },
    }));
    h.game.progressArrived();
    expect(setOutfit).toHaveBeenCalledWith('dog-a', 'none', expect.any(Date));
    expect(setOutfit).toHaveBeenCalledWith('dog-b', expect.any(String), expect.any(Date));
    expect(h.hud.value.dogs.find((d) => d.id === 'dog-a')?.outfit).toBe('none');
  });

  it('shows the calm retry when loading fails, and Try again loads the home on a fresh canvas', async () => {
    failNext = true;
    const h = await harness();
    expect(h.hud.value.phase).toBe('retry');
    h.game.actions.retryLoad();
    await vi.waitFor(() => expect(h.hud.value.phase).toBe('ready'));
    expect(h.fresh).toHaveBeenCalledTimes(1);
  });

  it('shows the calm retry once when a frame cannot finish, and Try again rebuilds the home', async () => {
    const h = await harness();
    vi.mocked(created[0].view.render).mockImplementation(() => {
      throw new Error('a draw that did not finish');
    });
    h.play(0.5);
    expect(h.hud.value.phase).toBe('retry');
    expect(created[0].view.render).toHaveBeenCalledTimes(1);
    expect(created[0].view.dispose).toHaveBeenCalled();
    expect(console.warn).toHaveBeenCalledTimes(1);
    h.game.actions.retryLoad();
    await vi.waitFor(() => expect(h.hud.value.phase).toBe('ready'));
    expect(h.fresh).toHaveBeenCalledTimes(1);
    h.play(0.5);
    expect(created[1].view.render).toHaveBeenCalled();
  });

  it('passes the latest measured controls to each view and skips unchanged measurements', async () => {
    const h = await harness();
    const hud = { topPx: 52, bottomPx: 202 };
    h.game.actions.setHudInsets?.(hud);
    h.game.actions.setHudInsets?.({ ...hud });
    expect(created[0].view.setHudInsets).toHaveBeenCalledExactlyOnceWith(hud);
    h.game.actions.retryLoad();
    await vi.waitFor(() => expect(h.hud.value.phase).toBe('ready'));
    expect(created[1].view.setHudInsets).toHaveBeenCalledExactlyOnceWith(hud);
  });

  it('applies a quality change made while the home was loading', async () => {
    let release = (): void => undefined;
    holdNext = new Promise((resolve) => {
      release = resolve;
    });
    const h = await harness({ quality: 'balanced' }, { waitForPhase: false });
    await vi.waitFor(() => expect(h.hud.value.phase).toBe('loading'));
    h.settings.value = { ...h.settings.value, quality: 'low', reducedMotion: 'on' };
    h.game.applySettings(h.settings.value);
    release();
    await vi.waitFor(() => expect(h.hud.value.phase).toBe('ready'));
    expect(created[0].quality).toBe('balanced');
    expect(created[0].view.setQuality).toHaveBeenCalledExactlyOnceWith('low');
    expect(created[0].view.setReducedMotion).toHaveBeenCalledExactlyOnceWith(true);
    h.game.applySettings(h.settings.value);
    expect(created[0].view.setQuality).toHaveBeenCalledTimes(1);
  });

  it('neither steps nor draws while play is paused, and carries on without catching up', async () => {
    const h = await harness();
    h.play(0.5);
    const draws = vi.mocked(created[0].view.render).mock.calls.length;
    h.game.setPaused(true);
    h.game.actions.serveFood('salmon');
    h.play(60);
    expect(created[0].view.render).toHaveBeenCalledTimes(draws);
    expect(bond(h.session, 'real')).toBe(0);
    h.game.setPaused(false);
    h.play(0.5);
    expect(vi.mocked(created[0].view.render).mock.calls.length).toBeGreaterThan(draws);
  });

  it('draws about 60 times a second on a 120 Hz display', async () => {
    const h = await harness();
    h.play(0.1);
    const before = vi.mocked(created[0].view.render).mock.calls.length;
    h.play(2, 1000 / 120);
    const draws = vi.mocked(created[0].view.render).mock.calls.length - before;
    expect(draws).toBeGreaterThanOrEqual(115);
    expect(draws).toBeLessThanOrEqual(125);
  });

  it('pets a dog from a button: one gentle stroke, counted as care', async () => {
    const h = await harness();
    h.play(0.1);
    h.game.actions.pet('dog-b');
    h.play(0.1);
    expect(h.session.real.current().dogs['dog-b']?.bond ?? 0).toBeGreaterThan(0);
    h.game.actions.pet('not-at-home');
    h.play(3);
    expect(h.hud.value.phase).toBe('ready');
  });

  it('shows the retry when the GPU context is lost, and retries on a fresh canvas', async () => {
    const h = await harness();
    created[0].contextLost?.();
    expect(h.hud.value.phase).toBe('retry');
    h.game.actions.retryLoad();
    await vi.waitFor(() => expect(h.hud.value.phase).toBe('ready'));
    expect(h.fresh).toHaveBeenCalledTimes(1);
    expect(created[0].view.dispose).toHaveBeenCalled();
  });

  it("changes who's home in place, loading again only for a dog not loaded yet", async () => {
    const h = await harness({ whoIsHome: ['dog-b'] });
    expect(h.hud.value.dogs.map((d) => d.id)).toEqual(['dog-b']);
    h.game.actions.setWhoIsHome('all');
    await vi.waitFor(() => expect(h.hud.value.dogs.map((d) => d.id)).toEqual(['dog-a', 'dog-b']));
    expect(created).toHaveLength(2);
    h.game.actions.setWhoIsHome(['dog-a']);
    expect(h.hud.value.dogs.map((d) => d.id)).toEqual(['dog-a']);
    expect(created).toHaveLength(2);
  });

  it('moves to the sandbox before any cheat, so the real save never sees its effects', async () => {
    const h = await harness();
    h.game.dev.setTimeScale(8);
    expect(h.session.inSandbox()).toBe(true);
    h.game.actions.serveFood('salmon');
    for (let i = 0; i < 24 && bond(h.session, 'active') === 0; i++) h.play(5);
    expect(bond(h.session, 'active')).toBeGreaterThan(0);
    expect(bond(h.session, 'real')).toBe(0);
  });

  it("carries each dog's identity mark to the HUD, or null for a dog without one", async () => {
    const h = await harness();
    expect(h.hud.value.roster).toEqual([
      { id: 'dog-a', name: 'Test dog-a', mark: MARK.url },
      { id: 'dog-b', name: 'Test dog-b', mark: null },
    ]);
    expect(h.hud.value.dogs.map((d) => d.mark)).toEqual([MARK.url, null]);
  });

  it('sends each toss with the player\'s view, so it comes up from the bottom of this very screen', async () => {
    const h = await harness();
    h.play(0.1);
    h.game.actions.tossToy('rope');
    h.play(0.1);
    const toss = sentIntents().find((intent) => intent.kind === 'toss-toy');
    expect(toss).toMatchObject({ kind: 'toss-toy', toy: 'rope', camera: { aspect: 0.5, zoom: 1, pan: 0, goal: null } });
  });

  describe('the view for a toss (gate G2 home.tossView)', () => {
    const tosses = (): Intent[] => sentIntents().filter((intent) => intent.kind === 'toss-toy');
    const asked = (view: GameView): string | undefined => vi.mocked(view.askTossView).mock.calls.at(-1)?.[0];

    describe('a floor toy drag', () => {
      const drag = () => vi.mocked(attachGestures).mock.calls.at(-1)?.[3];
      const aim = { x: 0.32, z: -0.41 };
      const lift = { kind: 'toss-toy', toy: 'ball', to: aim, aim } as const;
      const start = async () => {
        setGateOverride('play.dragToss', 'drag');
        const h = await harness({ devMode: true });
        h.play(0.1);
        return h;
      };

      it('lets a guest drag a toy even with the button option stored, and throws it on the next step', async () => {
        setGateOverride('play.dragToss', 'button');
        const h = await harness();
        h.play(0.1);
        const { view, toyInHand } = created[0];
        // The camera is still easing after the dogs.
        vi.mocked(view.tossViewReady).mockReturnValue(false);
        expect(drag()).toBeDefined();
        drag()!.aiming('ball');
        expect(toyInHand!('ball')).toBe(true);
        h.play(0.2);
        expect(asked(view)).toBe('follow');
        gestureSink?.(lift);
        drag()!.aiming(null);
        expect(tosses()).toEqual([]);
        h.play(1 / 60);
        expect(tosses()).toEqual([{ ...lift, camera: view.tossCamera() }]);
        expect(toyInHand!('ball')).toBe(false);
      });

      it.each([[60, 1], [120, 2]])('has a released toy leave the hand within one sim step at %i Hz, with the camera still moving', async (hz, most) => {
        const h = await start();
        const { view, toyInHand } = created[0];
        vi.mocked(view.tossViewReady).mockReturnValue(false);
        vi.mocked(view.tossCamera).mockReturnValue({ aspect: 0.5, zoom: 0.96, pan: 0.02, goal: { zoom: 1, pan: 0 } });
        const frame = () => h.play(1 / hz, 1000 / hz);
        drag()!.aiming('ball');
        for (let i = 0; i < 20; i++) frame();
        const from = h.game.dev.world().tick;
        gestureSink?.(lift);
        drag()!.aiming(null);
        // Before 2026-12-31 this waited for the whole-floor view: 40 to 180 frames, 7 s at most.
        let frames = 0;
        while (!h.game.dev.world().toys.ball?.inFlight && frames < 8 * hz) {
          frame();
          frames++;
        }
        expect(frames).toBeLessThanOrEqual(most);
        const world = h.game.dev.world();
        expect(world.tick - from).toBe(1);
        expect(world.toys.ball!.inFlight!.startedAt).toBeCloseTo(world.t, 9);
        expect(toyInHand!('ball')).toBe(false);
        expect(vi.mocked(view.askTossView).mock.calls.some(([ask]) => ask === 'widen')).toBe(false);
      });

      it('keeps the button path alone when chosen in dev mode', async () => {
        setGateOverride('play.dragToss', 'button');
        const h = await harness({ devMode: true });
        expect(drag()).toBeUndefined();
        expect(created[0].toyInHand).toBeUndefined();
        gestureSink?.(lift);
        h.play(0.1);
        expect(tosses()).toEqual([]);
        expect(asked(created[0].view)).toBe('follow');
      });

      it('keeps the flick aim through a fold without adding distance again', async () => {
        const h = await start();
        const { view, canvas } = created[0];
        vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 390, 780));
        drag()!.aiming('ball');
        h.play(0.2);
        const target = drag()!.floorAt(195, 420, { dx: 55, dy: 0, metres: 0.4 })!;
        expect(target.x).toBeCloseTo(0.4);
        expect(target.z).toBe(drag()!.floorAt(195, 420)!.z);
        vi.mocked(view.tossCamera).mockReturnValue({ aspect: 0, zoom: 1, pan: 0, goal: null });
        gestureSink?.({ ...lift, to: target, aim: target });
        drag()!.aiming(null);
        h.play(0.35);
        expect(tosses()).toEqual([]);
        const camera = { aspect: 0.8, zoom: 0, pan: 0.08, goal: null };
        vi.mocked(view.tossCamera).mockReturnValue(camera);
        h.play(0.3);
        expect(tosses()).toEqual([{ ...lift, to: target, aim: target, camera }]);
      });

      it('keeps aiming in the follow view as Care closes, and hands over one target at the lift', async () => {
        const h = await start();
        const { view, canvas, toyInHand } = created[0];
        vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 390, 780));
        vi.mocked(view.tossViewReady).mockReturnValue(false);
        h.game.actions.choosingToy(true);
        expect(toyInHand!('ball')).toBe(false);
        drag()!.aiming('ball');
        expect(toyInHand!('ball')).toBe(true);
        expect(toyInHand!('rope')).toBe(false);
        h.game.actions.choosingToy(false);
        h.play(0.2);
        expect(asked(view)).toBe('follow');
        expect(h.hud.value.tossViewActive).toBe(true);
        expect(h.hud.value.pendingToys).toEqual([]);
        expect(drag()!.floorAt(195, 10)).toMatchObject({ x: 0, z: -0.9 });
        // No sim step runs for a moment: the toy stays in the hand and the view rests for it.
        h.game.dev.setTimeScale(0);
        vi.mocked(view.tossCamera).mockClear();
        gestureSink?.(lift);
        drag()!.aiming(null);
        expect(view.tossCamera).toHaveBeenCalledTimes(1);
        h.play(0.05);
        expect(view.tossCamera).toHaveBeenCalledTimes(1);
        expect(tosses()).toEqual([]);
        expect(h.hud.value.pendingToys).toEqual(['ball']);
        expect(asked(view)).toBe('still');
        expect(toyInHand!('ball')).toBe(true);
        h.game.dev.setTimeScale(1);
        h.play(1 / 60);
        expect(tosses()).toEqual([{ ...lift, camera: view.tossCamera() }]);
        expect(toyInHand!('ball')).toBe(false);
        h.play(0.2);
        expect(tosses()).toHaveLength(1);
      });

      it.each([['at rest', null], ['still moving', { zoom: 0.7, pan: 0.09, lift: 0.05 }]] as const)('judges the throw in the view of the lift, the camera %s', async (_, goal) => {
        const h = await start();
        const { view } = created[0];
        const camera = { aspect: 390 / 844, zoom: 0.65, pan: 0.1, lift: 0.1, goal };
        vi.mocked(view.tossViewReady).mockReturnValue(goal === null);
        vi.mocked(view.tossCamera).mockReturnValue(camera);
        drag()!.aiming('ball');
        h.play(0.1);
        gestureSink?.(lift);
        drag()!.aiming(null);
        h.play(1 / 60);
        expect(tosses()).toEqual([{ ...lift, camera }]);
        expect(usableCamera(camera)).toBe(true);
      });

      it.each(['brief', 'long'] as const)('keeps a drag through a %s fold, lets the button through and uses the next usable view once', async length => {
        const h = await start();
        const { view, toyInHand } = created[0];
        drag()!.aiming('ball');
        h.play(0.1);
        vi.mocked(view.tossCamera).mockReturnValue({ aspect: 0, zoom: 1, pan: 0, goal: null });
        gestureSink?.(lift);
        drag()!.aiming(null);
        h.game.actions.tossToy('rope');
        h.play(0.2);
        expect(tosses()).toEqual([expect.objectContaining({ toy: 'rope' })]);
        expect(toyInHand!('ball')).toBe(true);
        vi.mocked(view.tossViewReady).mockReturnValue(false);
        if (length === 'long') h.play(7);
        expect(tosses()).toHaveLength(1);
        expect(toyInHand!('ball')).toBe(true);
        const camera = { aspect: 884 / 1104, zoom: 0.85, pan: 0.05, goal: { zoom: 0.9, pan: 0 } };
        vi.mocked(view.tossCamera).mockReturnValue(camera);
        h.play(0.3);
        expect(tosses().slice(1)).toEqual([{ ...lift, camera }]);
      });

      it('sends the held aim once if the view comes back while the picker is still open', async () => {
        const h = await start();
        const { view } = created[0];
        drag()!.aiming('ball');
        h.play(0.1);
        vi.mocked(view.tossCamera).mockReturnValue({ aspect: 0.1, zoom: 1, pan: 0, goal: null });
        vi.mocked(view.tossViewReady).mockReturnValue(false);
        gestureSink?.(lift);
        drag()!.aiming(null);
        h.play(7);
        h.game.actions.choosingToy(true);
        h.play(0.1);
        expect(asked(view)).toBe('still');
        expect(tosses()).toEqual([]);
        const camera = { aspect: 0.6, zoom: 0.8, pan: 0, goal: { zoom: 1, pan: 0 } };
        vi.mocked(view.tossCamera).mockReturnValue(camera);
        h.play(0.1);
        expect(tosses()).toEqual([{ ...lift, camera }]);
        h.game.actions.choosingToy(false);
        h.play(0.1);
        expect(tosses()).toHaveLength(1);
      });

      it('lets a later button choice wait for the camera to rest beside a drag kept through a fold', async () => {
        const h = await start();
        const { view, toyInHand } = created[0];
        drag()!.aiming('ball');
        h.play(0.1);
        vi.mocked(view.tossViewReady).mockReturnValue(false);
        vi.mocked(view.tossCamera).mockReturnValue({ aspect: 0.1, zoom: 1, pan: 0, goal: null });
        gestureSink?.(lift);
        drag()!.aiming(null);
        h.play(7);
        expect(asked(view)).toBe('still');
        h.game.actions.tossToy('rope');
        h.play(0.1);
        expect(asked(view)).toBe('still');
        expect(tosses()).toEqual([]);
        vi.mocked(view.tossViewReady).mockReturnValue(true);
        h.play(0.1);
        expect(tosses()).toEqual([expect.objectContaining({ toy: 'rope' })]);
        expect(toyInHand!('ball')).toBe(true);
        vi.mocked(view.tossViewReady).mockReturnValue(false);
        const camera = { aspect: 0.6, zoom: 0.8, pan: 0, goal: null };
        vi.mocked(view.tossCamera).mockReturnValue(camera);
        h.play(0.2);
        expect(tosses().slice(1)).toEqual([{ ...lift, camera }]);
      });

      it.each(['pickup', 'new home'])('lets %s clear a released drag while the view is unavailable', async action => {
        const h = await start();
        const { view, toyInHand } = created[0];
        nextRopeContact(false);
        h.play(0.02);
        drag()!.aiming('rope');
        h.play(0.1);
        vi.mocked(view.tossCamera).mockReturnValue({ aspect: 0.1, zoom: 1, pan: 0, goal: null });
        gestureSink?.({ ...lift, toy: 'rope' });
        drag()!.aiming(null);
        h.play(0.1);
        expect(toyInHand!('rope')).toBe(true);
        if (action === 'pickup') {
          nextRopeContact(true);
          nextRopeContact(false);
          h.play(0.1);
        } else h.game.actions.setWhoIsHome(['dog-b']);
        expect(toyInHand!('rope')).toBe(false);
        vi.mocked(view.tossCamera).mockReturnValue({ aspect: 0.5, zoom: 1, pan: 0, goal: null });
        h.play(0.2);
        expect(tosses()).toEqual([]);
      });

      it('keeps only the dragged toy out of view through retries and gives it back for the no-room line', async () => {
        const h = await start();
        const { toyInHand } = created[0];
        drag()!.aiming('ball');
        h.play(0.1);
        gestureSink?.(lift);
        drag()!.aiming(null);
        h.game.actions.tossToy('rope');
        expect(toyInHand!('rope')).toBe(false);
        for (let i = 0; i <= 3; i++) {
          vi.mocked(sim.stepWorld).mockImplementationOnce(w => ({
            ...w,
            toys: {
              ...w.toys,
              ball: { ...w.toys.ball!, asked: i < 3 ? { to: aim, aim, camera: created[0].view.tossCamera(), tryAt: 1 + i * 0.2, until: 3 } : null },
              rope: { pos: aim, heldBy: null, inFlight: null, asked: { to: aim, camera: null, tryAt: 1, until: 3 } },
            },
            events: i < 3 ? [] : [{ kind: 'no-room', toy: 'ball' }],
          }));
          h.play(1 / 60);
          expect(toyInHand!('ball')).toBe(i < 3);
          expect(toyInHand!('rope')).toBe(false);
        }
      });

      it.each(['before lift', 'while a fold keeps it in hand'] as const)('keeps one release through a nudge %s', async when => {
        const h = await start();
        const { view, toyInHand } = created[0];
        const view0 = view.tossCamera();
        const release = () => {
          gestureSink?.(lift);
          drag()!.aiming(null);
        };
        drag()!.aiming('ball');
        h.play(0.05);
        if (when !== 'before lift') {
          vi.mocked(view.tossCamera).mockReturnValue({ aspect: 0.1, zoom: 1, pan: 0, goal: null });
          release();
        }
        vi.mocked(sim.stepWorld).mockImplementationOnce(w => {
          const ball = w.toys.ball!;
          const inFlight = { from: ball.pos, to: { x: 0.4, z: -0.7 }, motion: 'roll' as const, startedAt: w.t, duration: 0.4, height: 0, arc: 0 };
          return { ...w, toys: { ...w.toys, ball: { ...ball, inFlight, sight: null } } };
        });
        h.play(0.05);
        vi.mocked(view.tossCamera).mockReturnValue(view0);
        if (when === 'before lift') release();
        h.play(0.15);
        expect(toyInHand!('ball')).toBe(true);
        expect(tosses()).toHaveLength(0);
        h.play(0.4);
        expect(tosses()).toEqual([{ ...lift, camera: view.tossCamera() }]);
      });

      it('stays in Follow through a cancelled drag, ignores a later lift and still offers Toy', async () => {
        const h = await start();
        drag()!.aiming('ball');
        h.play(0.1);
        expect(asked(created[0].view)).toBe('follow');
        drag()!.aiming(null);
        expect(created[0].toyInHand!('ball')).toBe(false);
        gestureSink?.(lift);
        h.play(0.1);
        expect(asked(created[0].view)).toBe('follow');
        expect(h.hud.value.tossViewActive).toBe(false);
        expect(tosses()).toEqual([]);
        h.game.actions.tossToy('ball');
        expect(created[0].toyInHand!('ball')).toBe(false);
        h.play(0.2);
        expect(tosses()).toHaveLength(1);
        expect(tosses()[0]).not.toHaveProperty('aim');
      });

      it('ends the drag when the keyboard chooses the same toy before the lift', async () => {
        const h = await start();
        const { toyInHand, view } = created[0];
        vi.mocked(view.tossViewReady).mockReturnValue(false);
        drag()!.aiming('ball');
        h.game.actions.tossToy('rope');
        expect(toyInHand!('ball')).toBe(true);
        h.game.actions.tossToy('ball');
        expect(toyInHand!('ball')).toBe(false);
        vi.mocked(view.tossViewReady).mockReturnValue(true);
        h.play(3);
        expect(toyInHand!('ball')).toBe(false);
        gestureSink?.(lift);
        drag()!.aiming(null);
        h.play(0.2);
        expect(tosses()).toEqual([
          expect.objectContaining({ toy: 'rope' }),
          expect.objectContaining({ toy: 'ball' }),
        ]);
        for (const toss of tosses()) expect(toss).not.toHaveProperty('aim');
      });

      it('keeps a pickup during the drag even if the toy comes back to the floor', async () => {
        const h = await start();
        nextRopeContact(false);
        h.play(0.02);
        drag()!.aiming('rope');
        h.play(0.05);
        expect(created[0].toyInHand!('rope')).toBe(true);
        expect(asked(created[0].view)).toBe('follow');
        nextRopeContact(true);
        nextRopeContact(false);
        h.play(0.1);
        expect(created[0].toyInHand!('rope')).toBe(false);
        gestureSink?.({ ...lift, toy: 'rope' });
        drag()!.aiming(null);
        h.play(0.1);
        expect(tosses()).toEqual([]);
        expect(asked(created[0].view)).toBe('follow');
      });
    });

    it('keeps the follow view while the toy picker is open, and a button toss waits until the camera rests, then goes judged there', async () => {
      const h = await harness();
      const view = created[0]!.view;
      let ready = false;
      const rest = { aspect: 0.46, zoom: 0.5, pan: 0.1, lift: 0.1, goal: null };
      vi.mocked(view.tossViewReady).mockImplementation(() => ready);
      vi.mocked(view.tossCamera).mockImplementation(() => (ready ? rest : { ...rest, zoom: 0.4, pan: 0.2, goal: { zoom: 0.5, pan: 0.1, lift: 0.1 } }));
      h.play(0.1);
      expect(asked(view)).toBe('follow');
      h.game.actions.choosingToy(true);
      h.play(0.1);
      expect(asked(view)).toBe('follow');
      h.game.actions.tossToy('rope');
      h.game.actions.choosingToy(false);
      h.play(0.5);
      // Still coming to rest: the toss waits for it.
      expect(tosses()).toEqual([]);
      expect(asked(view)).toBe('still');
      ready = true;
      // A quick frame with no sim step: the toss is handed over, and the view stays as it was judged in.
      h.play(0.004, 4);
      expect(tosses()).toEqual([]);
      expect(asked(view)).toBe('still');
      h.play(0.1);
      expect(tosses()).toEqual([expect.objectContaining({ kind: 'toss-toy', toy: 'rope', camera: rest })]);
      // The sim has it: the toy waiting to go or in the air holds the view from here.
      expect(asked(view)).toBe('follow');
      expect(vi.mocked(view.askTossView).mock.calls.some(([ask]) => ask === 'widen')).toBe(false);
    });

    it.each(['paused', 'hidden', 'suspended'])('keeps the camera wait while play is %s', async (away) => {
      const h = await harness();
      const view = created[0].view;
      vi.mocked(view.tossViewReady).mockReturnValue(false);
      h.play(0.1);
      h.game.actions.choosingToy(true);
      h.play(0.1);
      h.game.actions.tossToy('rope');
      h.game.actions.choosingToy(false);
      h.play(0.1);
      expect(tosses()).toEqual([]);
      if (away === 'paused') {
        h.game.setPaused(true);
        h.play(8);
        h.game.setPaused(false);
      } else if (away === 'hidden') {
        const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
        h.play(8);
        hidden.mockRestore();
      } else {
        clock += 8000; // No animation frames at all.
      }
      h.play(0.1);
      expect(tosses()).toEqual([]);
      expect(asked(view)).toBe('still');
      expect(h.hud.value.pendingToys).toEqual(['rope']);
      vi.mocked(view.tossViewReady).mockReturnValue(true);
      h.play(0.1);
      expect(tosses()).toHaveLength(1);
      expect(h.hud.value.pendingToys).toEqual([]);
    });

    it.each([250, 251, 300])('keeps the camera wait moving at a steady %i ms per active frame', async (frameMs) => {
      const h = await harness();
      vi.mocked(created[0].view.tossViewReady).mockReturnValue(false);
      h.play(0.001);
      h.game.actions.tossToy('rope');
      h.play(9, frameMs);
      expect(h.game.dev.world().tick).toBeGreaterThan(0);
      expect(tosses()).toHaveLength(1);
    });

    it.each([180, 8000])('leaves a %i ms gap out of a nearly complete wait when play is away', async (gap) => {
      const h = await harness();
      vi.mocked(created[0].view.tossViewReady).mockReturnValue(false);
      h.play(0.1);
      h.game.actions.tossToy('rope');
      h.play(TOSS_STILL_WAIT_MS / 1000 - 0.1);
      // A brief tab switch has visibility events. A single suspension may have no event at all.
      if (gap === 180) document.dispatchEvent(new Event('visibilitychange'));
      clock += gap;
      if (gap === 180) document.dispatchEvent(new Event('visibilitychange'));
      h.play(0.04);
      expect(tosses()).toEqual([]);
      h.play(0.2);
      expect(tosses()).toHaveLength(1);
    });

    it('at 120 Hz a skipped draw cannot count as a camera at rest', async () => {
      const h = await harness();
      const view = created[0].view;
      let pending = 'follow', drawn = 'follow', rested = false;
      vi.mocked(view.askTossView).mockImplementation((ask) => { pending = ask; });
      vi.mocked(view.render).mockImplementation(() => { drawn = pending; });
      vi.mocked(view.tossViewReady).mockImplementation(() => drawn === 'still' && rested);
      h.play(0.001, 16.7);
      expect(drawn).toBe('follow');
      h.game.actions.choosingToy(true);
      h.game.actions.tossToy('ball');
      h.game.actions.choosingToy(false);
      rested = true;
      h.play(0.001, 8.35);
      expect(drawn).toBe('follow');
      h.play(0.001, 8.35);
      expect(tosses()).toEqual([]);
      expect(drawn).toBe('still');
      h.play(0.001, 8.35);
      expect(h.hud.value.pendingToys).toEqual(['ball']);
      h.play(0.001, 8.35);
      expect(tosses()).toHaveLength(1);
      expect(h.hud.value.pendingToys).toEqual([]);
    });

    it('sends three quick choices of one toy on three turns, once each flight is over', async () => {
      const h = await harness();
      const view = created[0].view;
      vi.mocked(view.tossViewReady).mockReturnValue(false);
      h.play(0.1);
      for (let i = 0; i < 3; i++) h.game.actions.tossToy('ball');
      expect(h.hud.value.pendingToys).toEqual(['ball']);
      h.play(0.1);
      expect(tosses()).toEqual([]);
      vi.mocked(view.tossViewReady).mockReturnValue(true);
      h.play(0.1);
      expect(tosses()).toHaveLength(1);
      expect(h.game.dev.world().toys.ball?.inFlight).toBeTruthy();
      expect(h.hud.value.pendingToys).toEqual(['ball']);
      h.play(5);
      const turns = vi.mocked(sim.stepWorld).mock.calls.filter(([, intents]) => intents.some((i) => i.kind === 'toss-toy'));
      expect(turns).toHaveLength(3);
      expect(tosses()).toHaveLength(3);
      for (const [w] of turns) {
        expect(w.toys.ball?.inFlight).toBeFalsy();
        expect(w.toys.ball?.asked).toBeFalsy();
      }
      expect(h.hud.value.pendingToys).toEqual([]);
    });

    it('reserves space for a toss through the wait and the flight, then gives it back', async () => {
      const h = await harness();
      const ready = vi.mocked(created[0].view.tossViewReady);
      ready.mockReturnValue(false);
      h.play(0.1);
      h.game.actions.tossToy('ball');
      h.play(0.3);
      expect(h.hud.value.pendingToys).toEqual(['ball']);
      expect(h.hud.value.tossViewActive).toBe(true);
      ready.mockReturnValue(true);
      h.play(0.2);
      expect(h.game.dev.world().toys.ball?.inFlight).toBeTruthy();
      expect(h.hud.value.pendingToys).toEqual([]);
      expect(h.hud.value.tossViewActive).toBe(true);
      h.play(5);
      expect(h.hud.value.tossViewActive).toBe(false);
    });

    it('accepts another choice during a flight and clears the wait when starting a new home', async () => {
      const h = await harness();
      h.play(0.1);
      h.game.actions.tossToy('ball');
      h.play(0.1);
      expect(h.game.dev.world().toys.ball?.inFlight).toBeTruthy();
      expect(h.hud.value.pendingToys).toEqual([]);
      h.game.actions.tossToy('ball');
      h.play(0.1);
      expect(h.hud.value.pendingToys).toEqual(['ball']);
      h.game.actions.setWhoIsHome(['dog-b']);
      expect(h.hud.value.pendingToys).toEqual([]);
      h.play(0.2);
      expect(tosses()).toHaveLength(1);
    });

    const nextRopeContact = (holding: boolean): void => {
      vi.mocked(sim.stepWorld).mockImplementationOnce((w) => ({
        ...w,
        dogs: { ...w.dogs, 'dog-a': { ...w.dogs['dog-a'], holding: holding ? 'rope' : null } },
        toys: { ...w.toys, rope: { pos: { x: 0, z: 0 }, inFlight: null, heldBy: holding ? 'dog-a' : null } },
        events: [{ kind: holding ? 'pickup' : 'drop', toy: 'rope', dog: 'dog-a' }],
      }));
    };

    it('cancels the matching toss between dispatch and a sim step when a sandbox skip includes pickup and drop', async () => {
      const h = await harness();
      h.game.actions.choosingToy(true);
      h.play(0.1);
      h.game.dev.setTimeScale(0);
      h.game.actions.tossToy('rope');
      h.game.actions.tossToy('ball');
      h.game.actions.serveWater();
      h.game.actions.choosingToy(false);
      expect(created[0].view.tossCamera).toHaveBeenCalledTimes(2);
      expect(h.hud.value.pendingToys).toEqual(['ball', 'rope']);
      nextRopeContact(true);
      nextRopeContact(false);
      h.game.dev.skipSeconds(2 / 60);
      expect(h.hud.value.pendingToys).toEqual(['ball']);
      h.game.dev.setTimeScale(1);
      h.play(1 / 60);
      expect(tosses()).toEqual([expect.objectContaining({ toy: 'ball' })]);
      expect(sentIntents()).toContainEqual({ kind: 'serve-water' });
    });

    it('shows the toy with the dog on pickup and leaves it there when the camera is ready later', async () => {
      const h = await harness();
      const view = created[0].view;
      vi.mocked(view.tossViewReady).mockReturnValue(false);
      h.play(0.1);
      h.game.actions.tossToy('rope');
      h.game.actions.tossToy('rope');
      expect(h.hud.value.pendingToys).toEqual(['rope']);
      nextRopeContact(true);
      h.play(1 / 60);
      expect(h.hud.value.pendingToys).toEqual([]);
      expect(h.hud.value.dogs[0].holding).toBe('rope');
      h.game.actions.tossToy('rope');
      nextRopeContact(false);
      h.play(1 / 60);
      vi.mocked(view.tossViewReady).mockReturnValue(true);
      h.play(0.2);
      expect(h.hud.value.phase).toBe('ready');
      expect(h.hud.value.dogs[0].holding).toBeNull();
      expect(tosses()).toEqual([]);
    });

    it.each(['widen', 'nearer'])('leaves the view alone while a toy is chosen, even with %s saved earlier in dev mode', async (choice) => {
      setGateOverride('home.tossView', choice);
      expect(gateValue('home.tossView', true)).toBe('stay');
      const h = await harness({ devMode: true });
      const view = created[0]!.view;
      h.game.actions.choosingToy(true);
      h.play(0.1);
      h.game.actions.choosingToy(false);
      h.play(0.1);
      expect(vi.mocked(view.askTossView).mock.calls.every(([ask]) => ask === 'follow')).toBe(true);
      expect(tosses()).toEqual([]);
    });

    it('never keeps a toss waiting past its longest: it goes as things are (the hold then brings the camera to rest calmly)', async () => {
      const h = await harness();
      const view = created[0]!.view;
      vi.mocked(view.tossViewReady).mockImplementation(() => false);
      h.play(0.1);
      h.game.actions.tossToy('ball');
      h.play(TOSS_STILL_WAIT_MS / 1000 - 0.2);
      expect(tosses()).toEqual([]);
      h.play(0.4);
      expect(tosses()).toHaveLength(1);
    });

    it('with the camera standing still, tosses from the button at once', async () => {
      const h = await harness();
      h.play(0.1);
      h.game.actions.tossToy('rope');
      expect(tosses()).toEqual([]);
      h.play(1 / 60);
      expect(tosses()).toEqual([expect.objectContaining({ toy: 'rope' })]);
    });
  });

  it('tells the sim each time Care opens, so a dog who loves food can come over hopefully', async () => {
    const h = await harness();
    h.play(0.1);
    h.game.actions.careOpened();
    h.play(0.1);
    h.game.actions.careOpened();
    h.play(0.1);
    expect(sentIntents().filter((intent) => intent.kind === 'care-open')).toHaveLength(2);
  });

  it('sends every tap and stroke in the scene straight to the dogs, in order, with nothing held back', async () => {
    const h = await harness();
    gestureSink?.({ kind: 'tap-floor', at: { x: 0.1, z: 0.1 } });
    gestureSink?.({ kind: 'tap-dog', dog: 'dog-b' });
    gestureSink?.({ kind: 'tap-floor', at: { x: 0.2, z: 0.2 } });
    gestureSink?.({ kind: 'pet', dog: 'dog-a', region: 'head', phase: 'start', strokeSpeed: 80 });
    h.play(0.1);
    const sent = sentIntents().filter((intent) => ['tap-floor', 'tap-dog', 'pet'].includes(intent.kind));
    expect(sent).toEqual([
      { kind: 'tap-floor', at: { x: 0.1, z: 0.1 } },
      { kind: 'tap-dog', dog: 'dog-b' },
      { kind: 'tap-floor', at: { x: 0.2, z: 0.2 } },
      { kind: 'pet', dog: 'dog-a', region: 'head', phase: 'start', strokeSpeed: 80 },
    ]);
  });

  it('holds the G1 shy and mischievous reading and the newer habit lines until the owner confirms them', async () => {
    const contexts = (): SimContext[] => vi.mocked(sim.stepWorld).mock.calls.map(([, , ctx]) => ctx);
    const h = await harness();
    h.play(0.1);
    expect(contexts().at(-1)?.newMoods).toBe(false);
    setGateOverride('dogs.newMoods', 'proposed');
    setGateOverride('captions.newHabits', 'shown');
    // Overrides apply only in dev mode.
    const plain = await harness();
    plain.play(0.1);
    expect(contexts().at(-1)?.newMoods).toBe(false);
    const dev = await harness({ devMode: true });
    dev.play(0.1);
    expect(contexts().at(-1)?.newMoods).toBe(true);
  });

  it.each([false, true])('keeps the brighter look and full-bowl caption with earlier settings, dev mode %s', async (devMode) => {
    setGateOverride('care.boost', 'none');
    setGateOverride('care.waterRefill', 'held');
    const h = await harness({ devMode });
    h.play(0.5);
    h.game.actions.serveWater();
    h.play(0.2);
    expect(h.hud.value.caption).toBe('Fresh water is in the bowl.');
    expect(h.hud.value.careMoments).toBe(0);
    h.game.actions.pet('dog-a');
    h.play(0.5);
    expect(h.hud.value.caption).toBe('Fresh water is in the bowl.');
    expect(h.game.dev.world().dogs['dog-a'].attentive).toBeGreaterThan(0);
    expect(h.hud.value.careMoments).toBe(1);
  });

  it('records an outfit choice and shows it at once', async () => {
    const h = await harness();
    h.game.actions.setOutfit('dog-a', 'none');
    expect(created[0].view.setOutfit).toHaveBeenLastCalledWith('dog-a', 'none', expect.any(Date));
    expect(h.session.real.current().dogs['dog-a']?.outfit).toBe('none');
  });
});
