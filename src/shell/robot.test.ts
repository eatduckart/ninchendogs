// @vitest-environment happy-dom
/**
 * The robot player (src/sim/robot.ts) in the real shell, with a stand-in view: its calls, strokes, tosses
 * and servings go through GameActions and the gesture layer, and between them the page is hidden, turned,
 * paused, slowed, sent to the calm retry and opened again on the same device save. Every sim step the
 * shell takes keeps the same rules as in robot.test.ts, and three more hold for the shell itself: nothing
 * steps while nobody can play, the home always has everyone who is home today, and earned counts never go
 * down, whatever happened in between.
 *
 * The environment variables at the top of src/sim/robot.test.ts play a long run here too.
 */
import 'fake-indexeddb/auto';
import { signal } from '@preact/signals';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameAudio } from '../audio';
import { setGateOverride } from '../config/gates';
import { DEFAULT_SETTINGS, type Settings } from '../config/settings';
import { DOG_PACKS, rosterFor } from '../dogs/registry';
import type { GameView, GameViewOptions } from '../engine/types';
import type { ToyDrag } from '../input/gestures';
import { emptySave } from '../save/schema';
import { openSaveStore } from '../save/store';
import type { Save } from '../save/types';
import * as camera from '../scenes/home/camera';
import type * as Sim from '../sim';
import { draws, earnedFell, report, robotPlayer, SINGLES, switchesFor, watchRules, type Play } from '../sim/robot';
import { ROOM_CASES, roomSwitches, type RoomCase } from '../sim/robotFixtures';
import type { SimWorld } from '../sim/state';
import { VIEW_ASPECT } from '../sim/tossPath';
import type { Intent, SimContext, World } from '../sim/types';
import type { HudModel } from '../ui/types';
import { createGame } from './game';
import { BOOTING_HUD } from './hudModel';
import { createSaveSession } from './saveSession';

/** Told of every step the shell takes. */
let onStep: (prev: World, sent: readonly Intent[], next: World, ctx: SimContext) => void = () => undefined;
vi.mock('../sim', async (original) => {
  const actual = await original<typeof Sim>();
  return {
    ...actual,
    stepWorld: (w: World, sent: readonly Intent[], ctx: SimContext) => {
      const next = actual.stepWorld(w, sent, ctx);
      onStep(w, sent, next, ctx);
      return next;
    },
  };
});

/** What the stand-in view does next, and what the shell asked of it. */
const stage = { notYet: false, trip: false, still: true, drawn: 0, goingBack: 0, stop: () => undefined as void };
vi.mock('../engine/gameView', () => ({
  createGameView: async (_canvas: unknown, packs: readonly { id: string }[], options: GameViewOptions) => {
    if (stage.notYet) {
      stage.notYet = false;
      throw new Error('not ready yet');
    }
    if (packs.length === 0) throw new Error('a home with nobody in it');
    stage.stop = () => options.onContextLost?.();
    stage.goingBack = 0;
    const none = (): void => undefined;
    return {
      render: (_from: World, _to: World, alpha: number, subject?: string | null) => {
        // After a close view the camera takes about a second and a half to go back.
        stage.goingBack = subject ? 90 : Math.max(0, stage.goingBack - 1);
        if (stage.trip) {
          stage.trip = false;
          throw new Error('a frame that does not finish');
        }
        if (!(alpha >= 0 && alpha <= 1)) throw new Error(`drawn at ${alpha}`);
        stage.drawn++;
      },
      pick: () => ({ kind: 'none' }), setQuality: none, setReducedMotion: none, setOutfit: none, setHudInsets: none,
      tossCamera: () => ({ aspect: 0.46, zoom: 1, pan: 0, goal: null }), askTossView: none, tossViewReady: () => stage.still && stage.goingBack === 0,
      closeViewDone: () => stage.goingBack === 0,
      resize: none, stats: none, debug: {}, dispose: none,
    } as unknown as GameView;
  },
}));
let hand: ((intent: Intent) => void) = () => undefined;
let drag: ToyDrag | undefined;
vi.mock('../input/gestures', () => ({
  attachGestures: (_canvas: unknown, _view: unknown, sink: (intent: Intent) => void, toys?: ToyDrag) => {
    hand = sink;
    drag = toys;
    return () => undefined;
  },
}));

const node = globalThis as unknown as { process: { env: Readonly<Record<string, string | undefined>> }; setImmediate(run: () => void): void };
const { ROBOT_SEED, ROBOT_SWITCHES = 'today', ROBOT_MINUTES = '0', ROBOT_SESSION = '180' } = node.process.env;
const FILE = 'src/shell/robot.test.ts';
const FRAME_MS = 1000 / 60;

let frame: FrameRequestCallback = () => undefined;
let clock = 0;
let warned = '';
const hiddenListeners: EventListener[] = [];

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    frame = cb;
    return 1;
  });
  // A frame that cannot finish says why here; a finding repeats it (without a dog's id).
  warned = '';
  vi.spyOn(console, 'warn').mockImplementation((...words: unknown[]) => { warned = words.map(String).join(' '); });
  // Each visit's game listens for the page being hidden; a finished visit stops listening (endVisit).
  const add = document.addEventListener.bind(document);
  vi.spyOn(document, 'addEventListener').mockImplementation((type: string, listener: unknown) => {
    if (type === 'visibilitychange') hiddenListeners.push(listener as EventListener);
    add(type, listener as EventListener);
  });
});
const endVisit = (): void => {
  for (const listener of hiddenListeners.splice(0)) document.removeEventListener('visibilitychange', listener);
};
afterEach(() => {
  endVisit();
  onStep = () => undefined;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** A warning as a finding shows it: short, and with no dog's id. */
const quiet = (text: string): string => DOG_PACKS.reduce((t, pack) => t.replaceAll(pack.id, 'a dog'), text).slice(0, 160);

/** The browser's other work between frames: a device write goes on, a load moves along. */
const breathe = () => new Promise<void>((resolve) => { node.setImmediate(resolve); });

const audio = (): GameAudio => {
  const none = (): void => undefined;
  return { unlock: none, applySettings: none, play: none, startMusic: none, stopMusic: none, suspend: none, resume: none } as unknown as GameAudio;
};

/** One thing changed on purpose, to see that the shell's own rules notice. */
type Twist = 'another device' | 'away in name only' | 'one dog short';

/** One seed's play: a few visits on one device, each ending in a quick reload. Nothing carries over from the seed before. */
async function playSeed(seed: number, switches: string | RoomCase, seconds: number, twist?: Twist): Promise<{ readonly lines: readonly string[]; readonly kept: Save }> {
  const { name, values } = typeof switches === 'string' ? switchesFor(switches, seed) : roomSwitches(switches, seed);
  clock = 0;
  Object.assign(stage, { notYet: false, trip: false, still: true });
  vi.stubGlobal('indexedDB', new IDBFactory());
  localStorage.clear();
  for (const [key, option] of Object.entries(values)) setGateOverride(key, option);
  const { draw, between, pick } = draws(seed, 'robot:shell');
  const settings = signal<Settings>({ ...DEFAULT_SETTINGS, devMode: name !== 'today' });
  const lines: string[] = [];
  /** The most that has been earned on this device so far. */
  let kept: Save = emptySave('robot', 'robot', 0);
  let world: World | null = null;
  const tell = (what: string): void => {
    const at = world ? `step ${world.tick}, ` : '';
    lines.push(`robot: seed ${seed}, switches ${name}, ${at}in the shell: ${what}. Play it again: ROBOT_SEED=${seed} ROBOT_SWITCHES=${name} ROBOT_SESSION=${seconds} npx vitest run ${FILE}`);
  };
  /** What is still to happen, dealt without repeats, so a seed meets everything about once. */
  const deck: number[] = [];
  /** Nobody can play: any step now is one too many. */
  let away: string | null = null;

  for (let visit = 0, visits = 3; visit < visits; visit++) {
    const writer = { device: 'robot', build: 'robot', now: () => 1000 + clock };
    const session = createSaveSession(await openSaveStore('main', writer), writer);
    const counted = (when: string): void => {
      const now = session.real.current(), fell = earnedFell(kept, now);
      if (fell > 0) tell(`earned counts are ${fell} lower ${when}`);
      kept = now;
    };
    counted('after a quick reload');
    const hud = signal<HudModel>(BOOTING_HUD);
    const game = createGame({
      canvas: () => document.createElement('canvas'), freshCanvas: () => document.createElement('canvas'),
      settings, hud, audio: audio(), saves: Promise.resolve(session), packs: () => (twist === 'one dog short' ? DOG_PACKS.slice(0, 1) : DOG_PACKS), quality: () => 'balanced',
      seed: () => seed * 100 + visit, random: draw, onReady: () => undefined,
    });

    let watch = watchRules();
    let play: Play = () => [];
    const settle = (): void => {
      if (world) lines.push(...report({ seed, switches: name, seconds, world, findings: watch.findings }, FILE));
    };
    let before: Save = kept;
    world = null;
    onStep = (prev, sent, next, ctx) => {
      if (away) {
        tell(`a step while ${away}`);
        away = null;
      }
      if (prev !== world) {
        // A fresh world: a new visit, a retry, or someone else home today.
        settle();
        watch = watchRules();
        if (typeof switches !== 'string') {
          expect(settings.peek().devMode).toBe(true);
          expect(ctx.layout.roomHalfWidth).toBe(switches.halfWidth);
        }
        play = robotPlayer(seed * 1000 + clock, ctx, prev.order);
      }
      world = next;
      const after = session.real.current();
      watch.see({ prev: prev as SimWorld, next: next as SimWorld, events: next.events, sent, ctx, before, after });
      before = after;
    };
    const ready = async (): Promise<void> => {
      for (let i = 0; i < 200 && hud.value.phase !== 'ready' && hud.value.phase !== 'retry'; i++) await breathe();
    };
    const frames = (n: number, ms = FRAME_MS): void => {
      for (let i = 0; i < n; i++) {
        clock += ms;
        frame(clock);
      }
    };
    /** The player's choice, through the same buttons and gestures a person has. */
    const send = (intent: Intent): void => {
      switch (intent.kind) {
        case 'call': return game.actions.call(intent.dog);
        case 'serve-food': return game.actions.serveFood(intent.food);
        case 'serve-water': return game.actions.serveWater();
        case 'care-open': return game.actions.careOpened();
        case 'attend':
          game.actions.enterCloseUp(intent.dog);
          return game.actions.leaveCloseUp();
        case 'toss-toy':
          if (intent.aim && drag) {
            drag.aiming(intent.toy);
            hand(intent);
            return drag.aiming(null);
          }
          game.actions.choosingToy(true);
          game.actions.tossToy(intent.toy);
          return game.actions.choosingToy(false);
        case 'pet':
          // Now and then from the keyboard's Pet button.
          return intent.phase === 'start' && intent.region === 'back' && draw() < 0.3 ? game.actions.pet(intent.dog) : hand(intent);
        default: return hand(intent);
      }
    };
    const nobodyPlays = (why: string, meanwhile: () => void): void => {
      const { t } = game.dev.world();
      away = why;
      meanwhile();
      away = null;
      if (game.dev.world().t !== t) tell(`time moved on while ${why}`);
    };
    const retry = async (): Promise<void> => {
      nobodyPlays('the calm retry shows', () => frames(40));
      if (hud.value.phase !== 'retry') tell('no calm retry after the view stopped');
      stage.notYet = draw() < 0.3;
      // Half the time the player waits a moment first: the home may load again by itself.
      if (draw() < 0.5) {
        await breathe();
        await ready();
      }
      for (let tries = 0; tries < 2 && hud.value.phase === 'retry'; tries++) {
        game.actions.retryLoad();
        await ready();
      }
      counted('after a retry');
    };
    const happenings: readonly (() => void | Promise<void>)[] = [
      () => nobodyPlays('the page is hidden', () => {
        const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(twist !== 'away in name only');
        document.dispatchEvent(new Event('visibilitychange'));
        void session.real.flush();
        // Some browsers still send a few frames; then a long time passes.
        frames(pick([0, 3, 60]));
        clock += between(1, 3600) * 1000;
        hidden.mockRestore();
        document.dispatchEvent(new Event('visibilitychange'));
      }),
      () => nobodyPlays('the phone is held sideways', () => {
        game.setPaused(twist !== 'away in name only');
        frames(Math.round(between(5, 200)));
        game.setPaused(false);
      }),
      () => {
        game.resize();
        game.actions.setHudInsets?.({ topPx: between(0, 80), bottomPx: between(0, 300) });
      },
      () => {
        settings.value = {
          ...settings.value, sound: draw() < 0.5, volume: draw(), quality: pick(['auto', 'low', 'high']), reducedMotion: pick(['system', 'on', 'off']), keepDaytime: draw() < 0.5,
        };
        game.applySettings(settings.value);
      },
      () => {
        const pack = pick(DOG_PACKS);
        game.actions.setOutfit(pack.id, pick([...pack.outfits.map((o) => o.id), 'none', 'seasonal']));
      },
      () => {
        const whoIsHome = draw() < 0.6 ? 'all' : [pick(DOG_PACKS).id];
        settings.value = { ...settings.value, whoIsHome };
        game.actions.setWhoIsHome(whoIsHome);
      },
      // A busy phone: long frames, then one long gap.
      () => {
        frames(20, between(60, 400));
        frames(1, 5000);
      },
      () => {
        stage.still = !stage.still;
      },
      () => {
        stage.stop();
        return retry();
      },
      () => {
        stage.trip = true;
        frames(4);
        return retry();
      },
    ];

    game.start();
    await ready();
    let next = between(3, 10);
    for (let s = 0; s < seconds / visits; s += 1) {
      for (let i = 0; i < 60; i++) {
        for (const intent of play(game.dev.world())) send(intent);
        frames(1);
      }
      await breathe();
      if (s >= next) {
        next = s + between(4, 16);
        if (deck.length === 0) deck.push(...happenings.keys());
        await happenings[deck.splice(Math.floor(draw() * deck.length), 1)[0] as number]!();
        await ready();
      }
      const home = rosterFor(settings.value.whoIsHome).length;
      if (hud.value.phase !== 'ready' || hud.value.dogs.length !== home || game.dev.world().order.length !== home) tell(`${hud.value.dogs.length} of ${home} at home, showing ${hud.value.phase}${warned ? ` (${quiet(warned)})` : ''}`);
      if (/undefined|null|NaN|\[object/.test(hud.value.caption ?? '')) tell('a caption with something missing');
      counted('during play');
    }
    settle();
    // The page closes right after the last moment of care: only what main.ts does on the way out, then a new visit at once.
    counted('at the end of a visit');
    void session.real.flush();
    onStep = () => undefined;
    frame = () => undefined;
    // The few turns of the event loop a closing page still has: a write already under way needs about five,
    // and two moments of care right at the end can need two writes, one after the other.
    for (let i = 0; i < 16; i++) await breathe();
    endVisit();
    if (twist === 'another device') vi.stubGlobal('indexedDB', new IDBFactory());
  }
  return { lines: [...new Set(lines)], kept };
}

describe.skipIf(ROBOT_SEED !== undefined)('a short run through the shell', () => {
  it.each([[1, 'today'], [2, 'december'], [3, 'all'], [4, 'each'], [5, 'today'], [6, 'december'], [7, 'all'], [8, 'each']] as const)('keeps the rules from seed %i with switches %s', async (seed, switches) => {
    stage.drawn = 0;
    expect((await playSeed(seed, switches, 180)).lines).toEqual([]);
    expect(stage.drawn).toBeGreaterThan(5000);
  }, 60_000);

  it.each(ROOM_CASES)('fits the view to the selected plan through the shell with $name', async (choice) => {
    const follow = vi.spyOn(camera, 'followFraming');
    for (const seed of [3, 7]) expect((await playSeed(seed, choice, 180)).lines).toEqual([]);
    // A toss without a camera uses VIEW_ASPECT. Check that the player itself supplied a Follow view.
    expect(follow.mock.calls.some(([, , aspect]) => aspect !== VIEW_ASPECT)).toBe(true);
    for (const [near, far, aspect, layout] of follow.mock.calls) {
      expect(layout.roomHalfWidth).toBe(choice.halfWidth);
      expect(near).toEqual(camera.fitNearFraming(aspect, layout));
      expect(far).toEqual(camera.fitFarFraming(aspect, layout));
    }
  }, 60_000);

  it('and the same seed gives the same play, whatever was played before it', async () => {
    const first = await playSeed(9, 'all', 90);
    expect(Object.values(first.kept.dogs).reduce((sum, dog) => sum + dog.bond, 0)).toBeGreaterThan(0);
    await playSeed(10, 'today', 30);
    // (An outfit choice carries the device's own clock, so only what was earned is compared.)
    const again = await playSeed(9, 'all', 90);
    expect([earnedFell(first.kept, again.kept), earnedFell(again.kept, first.kept)]).toEqual([0, 0]);
  }, 60_000);
});

describe.skipIf(ROBOT_SEED !== undefined)('the shell rules', () => {
  it.each([
    ['another device', /seed 5, .*earned counts are \d+ lower after a quick reload/],
    ['away in name only', /seed 5, .*a step while the (page is hidden|phone is held sideways)/],
    ['one dog short', /seed 5, .*1 of 2 at home/],
  ] as const)('see it when they are not kept: %s', async (twist, line) => {
    const { lines } = await playSeed(5, 'today', 180, twist);
    expect(lines.join('\n')).toMatch(line);
  }, 60_000);
});

describe.runIf(ROBOT_SEED !== undefined)('a long run through the shell', () => {
  const minutes = Number(ROBOT_MINUTES);
  it('keeps the rules from the seed it was given', async () => {
    const first = Number(ROBOT_SEED), until = performance.now() + minutes * 60_000, sets = ROBOT_SWITCHES.split(',');
    const found: string[] = [];
    let sessions = 0;
    do {
      const set = sets[sessions % sets.length] as string;
      // One switch at a time takes its turn by its own count, so every one comes round whatever sits beside it.
      const switches = set === 'each' ? SINGLES[(first + Math.floor(sessions / sets.length)) % SINGLES.length] as string : set;
      found.push(...(await playSeed(first + sessions, switches, Number(ROBOT_SESSION))).lines);
      sessions++;
    } while (performance.now() < until);
    console.info([
      `robot: ${sessions} sessions through the shell from seed ${first}, switches ${ROBOT_SWITCHES}: ${found.length === 0 ? 'every rule kept.' : `${found.length} to look at.`}`,
      ...found.slice(0, 20),
    ].join('\n'));
    expect(found.length).toBe(0);
  }, minutes * 60_000 + 10 * 60_000);
});
