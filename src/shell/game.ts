/**
 * The running game: one simulation, one 3D view and the save, driven by one animation-frame
 * loop. Everything here works from dog packs and sim state; no dog is named, so any roster
 * plays the same way.
 *
 * Loading rule (guardrail 3): the home is shown only once every dog at home has loaded; any
 * failure, a lost GPU context or a frame that cannot finish shows the calm "getting things
 * ready" retry instead, and the retry always draws on a fresh canvas.
 * Time rule (guardrail 2): the simulation steps only while the page is visible, the home is on
 * screen and play is not paused (a phone held sideways), a few steps per frame at most, so time
 * away changes nothing.
 */
import type { Signal } from '@preact/signals';
import type { GameAudio } from '../audio';
import { gateValue, RELEASE_SWITCHES, type GameFeatures } from '../config/gates';
import { prefersReducedMotion, type Settings } from '../config/settings';
import type { DevHooks } from '../dev/types';
import { rosterFor } from '../dogs/registry';
import type { DogId, DogPack, OutfitChoice } from '../dogs/types';
import { createGameView } from '../engine/gameView';
import { tossHolds } from '../engine/tossFrame';
import { createTossQueue } from './tossQueue';
import type { CloseUpStroke, GameView, Quality } from '../engine/types';
import type { HudInsets } from '../game/hudInsets';
import { FOOD_IDS, type FoodId, type ToyId } from '../game/ids';
import { attachGestures } from '../input/gestures';
import { applyEvents, chooseOutfit, outfitChoice } from '../save/apply';
import { HOME } from '../scenes/home/layout';
import { createWorld, SIM_HZ, stepWorld } from '../sim';
import { mindReadout } from '../sim/readout';
import type { Intent, SimContext, Vec2, World } from '../sim/types';
import { stepCaption, type StepCaption } from '../strings/captions';
import type { GameActions, HudModel } from '../ui/types';
import { MAX_FRAME_MS, tickClock } from './clock';
import { chipsFor, patchHud, pendingToysFor } from './hudModel';
import { lightingTime } from './lightingTime';
import { FRESH_PACE, pace, type PaceState } from './pacing';
import type { SaveSession } from './saveSession';

/** The HUD follows the simulation about ten times a second. */
const HUD_INTERVAL_MS = 100;
/** A caption stays up this long after the moment it describes. */
const CAPTION_MS = 5000;
/** Give a refill or toss answer time to be read. */
const ANSWER_HOLD_MS = 2500;
/** Dev "skip ahead" steps this many sim steps per task, so the page stays responsive. */
const SKIP_CHUNK_STEPS = 3000;
const MAX_SKIP_SECONDS = 3600;
const DEFAULT_TOY: ToyId = 'ball';
/** A pet from a button (keyboard, switch access) is one slow stroke along the back this long. */
const BUTTON_PET_MS = 1500;
const BUTTON_PET_STROKE = { region: 'back', strokeSpeed: 120 } as const;

export interface GameDeps {
  /** The canvas the view draws on now. */
  readonly canvas: () => HTMLCanvasElement;
  /** Swaps in a fresh canvas (a lost GPU context cannot be used again) and returns it. */
  readonly freshCanvas: () => HTMLCanvasElement;
  readonly settings: Signal<Settings>;
  readonly hud: Signal<HudModel>;
  readonly audio: GameAudio;
  /** Resolves once the save is open (it never rejects). */
  readonly saves: Promise<SaveSession>;
  /** Every pack this session may show (the roster, plus dev-only packs when asked for). */
  readonly packs: () => readonly DogPack[];
  readonly quality: () => Quality;
  /** A per-session random seed for the simulation. */
  readonly seed: () => number;
  readonly random: () => number;
  /** The home is on screen with these dogs. */
  readonly onReady: (packs: readonly DogPack[]) => void;
}

export interface Game {
  readonly actions: GameActions;
  readonly dev: DevHooks;
  /** Loads the home for the dogs at home and starts the frame loop. */
  start(): void;
  /** Applies graphics and motion settings to the view. */
  applySettings(settings: Settings): void;
  /** Pauses play while the home cannot be seen or used (a phone held sideways): no steps, no drawing. */
  setPaused(paused: boolean): void;
  resize(): void;
  /** Progress arrived from elsewhere (an imported copy, the online copy): outfits are reapplied and the HUD redrawn. */
  progressArrived(): void;
}

interface Loaded {
  readonly packs: readonly DogPack[];
  readonly view: GameView;
  readonly features: GameFeatures;
  readonly detach: () => void;
}

const emptyContext = (): SimContext => ({ packs: new Map(), layout: HOME });

export function createGame(deps: GameDeps): Game {
  const { hud, settings, audio } = deps;
  let generation = 0;
  let loaded: Loaded | null = null;
  let saves: SaveSession | null = null;
  let ctx = emptyContext();
  let curr: World = createWorld(ctx, { seed: 0, roster: [] });
  let prev = curr;
  let intents: Intent[] = [];
  let carry = 0;
  let lastFrame: number | null = null;
  /** The latest frame's timestamp: captions and the HUD follow frame time. */
  let frameTime = 0;
  /** The camera wait runs in real milliseconds of active play, independent of dev speed or skips. */
  let tossTime = 0;
  let previousFrameWasSlow = false;
  let lastHud = -Infinity;
  let hudInsets: HudInsets | undefined;
  let timeScale = 1;
  let skipping = false;
  /** The next load draws on a fresh canvas: the last attempt failed or lost its GPU context. */
  let freshCanvasNext = false;
  let paused = false;
  let paceState: PaceState = FRESH_PACE;
  /** When each button pet ends, in frame time. */
  const petEnds = new Map<DogId, number>();
  type Stroke = Extract<Intent, { kind: 'pet' }>;
  let stroke: Stroke | null = null;
  let waitingEntry: Stroke | { kind: 'key'; dog: DogId } | null = null;
  let returningToRoom = false;
  let musicStarted = false;
  let caption: (StepCaption & { readonly until: number; readonly holdUntil: number }) | null = null;
  /** Care moments finished this visit (never saved); the HUD carries it for first-run cards. */
  let careMoments = 0;
  let applied: { quality: Quality; reducedMotion: boolean } | null = null;
  /** Gate G1's lines for the newer habit moments (read as each home loads). */
  let newHabitLines = false;
  /** The player has the toy picker open. */
  let pickingToy = false;
  /**
   * Tosses on their way to the sim, each waiting for the camera to stand still in the view it is judged
   * in (gate G2 'home.tossView', read as each home loads: widen to the whole floor, or stay).
   */
  let tosses = createTossQueue<{ readonly toy: ToyId; readonly to: Vec2 }>('widen');

  void deps.saves.then((session) => {
    saves = session;
  });

  const setHud = (patch: Partial<HudModel>): void => {
    const next = patchHud(hud.peek(), patch);
    if (next !== hud.peek()) hud.value = next;
  };
  const rosterLabels = (): HudModel['roster'] =>
    deps.packs().map((p) => ({ id: p.id, name: p.name, mark: p.mark?.url ?? null }));
  const packsAtHome = (): readonly DogPack[] => rosterFor(settings.peek().whoIsHome, deps.packs());
  const nameOf = (id: DogId): string => ctx.packs.get(id)?.name ?? '';
  const outfitOf = (pack: DogPack): OutfitChoice =>
    saves ? outfitChoice(saves.active().current(), pack.id, pack.defaultOutfit) : pack.defaultOutfit;

  function refreshHud(now: number): void {
    lastHud = now;
    const text = caption && now < caption.until ? caption.text : null;
    if (!text) caption = null;
    const pendingToys = pendingToysFor(curr, tosses.pending);
    setHud({
      dogs: chipsFor(curr, ctx.packs, outfitOf), caption: text, careMoments, pendingToys,
      tossViewActive: pendingToys.length > 0 || tossHolds(curr),
    });
  }

  /** Every step's events: progress for the save, sounds, and a caption for moments worth one. */
  function consume({ events, playerCare }: World, quiet: boolean): void {
    const care = events.filter((e) => e.kind === 'care');
    if (care.length > 0 && saves) {
      const now = Date.now();
      saves.active().update((s) => applyEvents(s, care, now));
    }
    // A pickup can come and go between draws, including while skipping ahead.
    for (const event of events) if (event.kind === 'pickup') {
      tosses.pickedUp(event.toy);
      // A sandbox skip can reach pickup before an already dispatched toss gets its first step.
      intents = intents.filter((intent) => intent.kind !== 'toss-toy' || intent.toy !== event.toy);
      lastHud = -Infinity;
    }
    if (quiet) return;
    careMoments += playerCare ?? 0;
    for (const event of events) if (event.kind === 'cue') audio.play(event.cue, event.dog !== null);
    // One line a step: an answer to the player first, and a passing moment never covers one at once.
    const line = stepCaption(events, nameOf, { newHabitLines });
    // A passing moment can arrive before the next HUD refresh. Give each stroke
    // time on screen, but let a new stroke take its place and keep direct answers first.
    if (line && (!caption || frameTime >= caption.holdUntil || line.kind === 'answer'
      || (line.kind === 'stroke' && caption.kind === 'stroke'))) {
      const hold = line.kind === 'answer' ? ANSWER_HOLD_MS : line.kind === 'stroke' ? BUTTON_PET_MS : 0;
      caption = { ...line, until: frameTime + CAPTION_MS, holdUntil: frameTime + hold };
    }
  }

  function step(): void {
    prev = curr;
    curr = stepWorld(curr, intents, ctx);
    intents = [];
    tosses.stepped();
    consume(curr, false);
  }

  /** A fresh session for these dogs: calm, content, and each comes over to say hello. */
  function startWorld(packs: readonly DogPack[], features: GameFeatures): void {
    if (hudInsets) loaded?.view.setHudInsets?.(hudInsets);
    const devMode = settings.peek().devMode;
    // Gate G1: the shy and mischievous reading and the newer habit lines wait on the owner's
    // confirmation; the decided or held option, or a dev-mode override.
    newHabitLines = gateValue('captions.newHabits', devMode) === 'shown';
    // Gate G2: whether the camera widens to the whole floor for a toss, or holds the follow view it has.
    tosses = createTossQueue(gateValue('home.tossView', devMode) === 'stay' ? 'stay' : 'widen');
    tosses.choosing(pickingToy);
    tossTime = 0;
    stroke = null;
    waitingEntry = null;
    petEnds.clear();
    previousFrameWasSlow = false;
    ctx = {
      packs: new Map(packs.map((p) => [p.id, p])),
      layout: HOME,
      features,
      newMoods: gateValue('dogs.newMoods', devMode) === 'proposed',
    };
    curr = createWorld(ctx, { seed: deps.seed(), roster: packs.map((p) => p.id) });
    prev = curr;
    carry = 0;
    caption = null;
    intents = curr.order.map((dog) => ({ kind: 'call', dog }));
  }

  function teardown(): void {
    if (!loaded) return;
    loaded.detach();
    loaded.view.dispose();
    loaded = null;
  }

  async function load(packs: readonly DogPack[]): Promise<void> {
    const token = ++generation;
    teardown();
    applied = null;
    const devMode = settings.peek().devMode;
    // Read once per view. A change in Gates applies on reload, including after a roster change.
    const features: GameFeatures = Object.freeze(Object.fromEntries(
      RELEASE_SWITCHES.map(({ key }) => [key, gateValue(key, devMode)]),
    ));
    setHud({ phase: 'loading', progress: 0, dogs: [], caption: null, roster: rosterLabels(), features, closeUp: null });
    const canvas = freshCanvasNext ? deps.freshCanvas() : deps.canvas();
    freshCanvasNext = false;
    // The view is built with these, and they are recorded as applied: anything that changes
    // while the home loads is applied once it is ready.
    const quality = deps.quality();
    const reducedMotion = prefersReducedMotion(settings.peek().reducedMotion);
    const search = typeof location === 'undefined' ? '' : location.search;
    let view: GameView;
    try {
      view = await createGameView(canvas, packs, {
        quality,
        reducedMotion,
        features,
        lightingTime: () => lightingTime(settings.peek().keepDaytime, settings.peek().devMode, search),
        onProgress: (fraction) => {
          if (token === generation) setHud({ progress: Math.round(fraction * 100) / 100 });
        },
        onContextLost: () => {
          if (token !== generation) return;
          freshCanvasNext = true;
          setHud({ phase: 'retry' });
        },
      });
    } catch (error) {
      if (token !== generation) return;
      freshCanvasNext = true;
      console.warn('The home is not ready yet; the calm retry is showing.', error);
      setHud({ phase: 'retry' });
      return;
    }
    const session = await deps.saves;
    if (token !== generation) {
      view.dispose();
      return;
    }
    saves = session;
    loaded = { packs, view, features, detach: attachGestures(canvas, view, gesture) };
    returningToRoom = false;
    applied = { quality, reducedMotion };
    applySettings(settings.peek());
    paceState = FRESH_PACE;
    const now = new Date();
    for (const pack of packs) view.setOutfit(pack.id, outfitOf(pack), now);
    startWorld(packs, features);
    setHud({ phase: 'ready', progress: 1 });
    refreshHud(frameTime);
    if (!musicStarted) {
      musicStarted = true;
      audio.startMusic(new Date());
    }
    deps.onReady(packs);
  }

  function closeUpEnabled(): boolean {
    const mode = ctx.features?.['home.closeUp'];
    return mode === 'close-up' || mode === 'close-up-expressions';
  }

  function enterCloseUp(dog: DogId): void {
    const current = hud.peek();
    if (!closeUpEnabled() || current.phase !== 'ready' || current.tossViewActive || !ctx.packs.has(dog) || current.closeUp === dog) return;
    waitingEntry = null;
    if (current.closeUp) endCloseStroke(current.closeUp);
    returningToRoom = false;
    setHud({ closeUp: dog });
    intents.push({ kind: 'attend', dog });
  }

  function endCloseStroke(dog: DogId): void {
    if (stroke) intents.push({ ...stroke, phase: 'end' });
    stroke = null;
    if (petEnds.delete(dog)) intents.push({ kind: 'pet', dog, phase: 'end', ...BUTTON_PET_STROKE });
  }

  function leaveCloseUp(): void {
    waitingEntry = null;
    const dog = hud.peek().closeUp;
    if (!dog) return;
    endCloseStroke(dog);
    returningToRoom = true;
    setHud({ closeUp: null });
  }

  // Floor, prop and toy taps all arrive as tap-floor. Only the room takes that invitation.
  function gesture(intent: Intent): void {
    const subject = hud.peek().closeUp;
    if (subject && (intent.kind === 'tap-floor' || ('dog' in intent && intent.dog !== subject))) return;
    if (intent.kind === 'pet' && closeUpEnabled()) {
      // The flight keeps its room view. Answer once on contact and remember
      // the latest part of this stroke only while that hand is still down.
      if (intent.phase === 'start' && hud.peek().tossViewActive) {
        intents.push({ kind: 'tap-dog', dog: intent.dog });
        waitingEntry = intent;
        return;
      }
      if (intent.phase !== 'start' && waitingEntry?.kind === 'pet' && waitingEntry.dog === intent.dog) {
        waitingEntry = intent.phase === 'end' ? null : intent;
        return;
      }
      // A stroke can begin on the way into the view. After Back, the remaining
      // pointer moves belong to the old stroke until the hand lifts.
      if (intent.phase === 'start') enterCloseUp(intent.dog);
      else if (!stroke) return;
      if (hud.peek().closeUp !== intent.dog) return;
      if (petEnds.delete(intent.dog)) intent = { ...intent, phase: 'move' };
      stroke = intent.phase === 'end' ? null : intent;
    }
    intents.push(intent);
    if (intent.kind === 'tap-dog') enterCloseUp(intent.dog);
  }

  /** Ends button pets whose stroke is done. */
  function endButtonPets(now: number): void {
    for (const [dog, end] of petEnds) {
      if (now < end) continue;
      petEnds.delete(dog);
      intents.push({ kind: 'pet', dog, phase: 'end', ...BUTTON_PET_STROKE });
    }
  }

  /** Speeds are finite, nonnegative CSS pixels per second. The Pet key uses the same 120 as its sim intent. */
  function closeUpStroke(dog: DogId | null): CloseUpStroke | null {
    if (!dog || ctx.features?.['home.closeUp'] !== 'close-up-expressions') return null;
    if (stroke?.dog === dog) return { source: 'pointer', strokeSpeed: stroke.strokeSpeed };
    return petEnds.has(dog) ? { source: 'key', strokeSpeed: BUTTON_PET_STROKE.strokeSpeed } : null;
  }

  /** Draws when the pacer says a draw is due: about 60 a second at most, whatever the display. */
  function draw(view: GameView, from: World, to: World, alpha: number, now: number): void {
    const paced = pace(paceState, now);
    paceState = paced.state;
    if (!paced.draw) return;
    // Readiness describes the last draw. A skipped frame must never count as a wider view.
    const ask = tosses.cameraAsk(tossTime);
    // After landing, Follow may still be moving. Let it come to rest for the waiting entry.
    view.askTossView(waitingEntry && ask === 'follow' && !tossHolds(to) ? 'still' : ask);
    const subject = hud.peek().closeUp;
    view.render(from, to, alpha, subject, closeUpStroke(subject));
    if (returningToRoom && view.tossViewReady()) returningToRoom = false;
  }

  function advance(view: GameView, elapsed: number, now: number): void {
    if (skipping) {
      // A dev skip is stepping between frames; the dogs keep breathing meanwhile.
      draw(view, curr, curr, 1, now);
      return;
    }
    // Leave an isolated suspension out of the wait. Sustained slow play still advances it,
    // with the same bound per active frame as the simulation clock.
    const slow = elapsed > MAX_FRAME_MS;
    if (timeScale > 0 && elapsed > 0 && (!slow || previousFrameWasSlow)) tossTime += Math.min(elapsed, MAX_FRAME_MS);
    previousFrameWasSlow = timeScale > 0 && slow;
    endButtonPets(now);
    sendWaitingTosses(view);
    const tick = tickClock(carry, elapsed, timeScale);
    carry = tick.carry;
    for (let i = 0; i < tick.steps; i++) step();
    // Drawn even when no step ran: breathing and blinking never stop.
    draw(view, prev, curr, tick.alpha, now);
    // Let the picker offer a toy again as soon as the last waiting choice has an answer.
    if (now - lastHud >= HUD_INTERVAL_MS
      || hud.peek().pendingToys?.some((toy) => !tosses.pending(toy) && !curr.toys[toy]?.asked)) refreshHud(now);
    if (waitingEntry && !hud.peek().tossViewActive && view.tossViewReady()) {
      const entry = waitingEntry;
      waitingEntry = null;
      if (entry.kind === 'key') actions.pet(entry.dog);
      else gesture({ ...entry, phase: 'start' });
    }
  }

  /**
   * A frame that cannot finish would throw again on every frame, freezing the dogs: show the
   * calm retry instead (once), and let Try again rebuild the home on a fresh canvas.
   */
  function frameDidNotFinish(error: unknown): void {
    console.warn('A frame did not finish; the calm retry is showing.', error);
    freshCanvasNext = true;
    generation++;
    try {
      teardown();
    } catch {
      loaded = null;
    }
    setHud({ phase: 'retry' });
  }

  function frame(now: number): void {
    requestAnimationFrame(frame);
    const elapsed = lastFrame === null ? 0 : now - lastFrame;
    frameTime = now;
    if (!loaded || hud.peek().phase !== 'ready' || document.hidden || paused) {
      lastFrame = null;
      return;
    }
    lastFrame = now;
    try {
      advance(loaded.view, elapsed, now);
    } catch (error) {
      frameDidNotFinish(error);
    }
  }

  function applySettings(next: Settings): void {
    if (!loaded) return;
    const quality = deps.quality();
    const reducedMotion = prefersReducedMotion(next.reducedMotion);
    if (applied?.quality !== quality) loaded.view.setQuality(quality);
    if (applied?.reducedMotion !== reducedMotion) loaded.view.setReducedMotion(reducedMotion);
    applied = { quality, reducedMotion };
  }

  /** Who's home changed: a fresh world when every dog is already loaded, else a fresh load. */
  function setWhoIsHome(choice: 'all' | readonly DogId[]): void {
    const next = rosterFor(choice, deps.packs());
    const ids = next.map((p) => p.id);
    if (loaded && ids.length === curr.order.length && ids.every((id, i) => curr.order[i] === id)) return;
    if (loaded && hud.peek().phase === 'ready' && next.every((p) => loaded?.packs.includes(p))) {
      leaveCloseUp();
      startWorld(next, loaded.features);
      refreshHud(frameTime);
      return;
    }
    void load(next);
  }

  /** A spot on the open floor in front of the player, a little different every time. */
  function tossTarget(): Vec2 {
    const { floor } = HOME;
    const x = floor.minX * 0.6 + (floor.maxX - floor.minX) * 0.6 * deps.random();
    const z = floor.minZ * 0.5 + (0.3 - floor.minZ * 0.5) * deps.random();
    return { x, z };
  }

  /** Hands a toss to the sim, judged in the view as last drawn (sim TossCamera). */
  function sendToss(view: GameView | null, toy: ToyId, to: Vec2): void {
    // Judged in the player's own view: the toy comes up from the bottom of this screen and lands in plain view on it.
    const camera = view && hud.peek().phase === 'ready' ? view.tossCamera() : undefined;
    intents.push({ kind: 'toss-toy', toy, to, ...(camera ? { camera } : {}) });
  }

  /**
   * Gate G2: tosses go once the camera stands still in the view each needs (so each is judged in the
   * view drawn while it flies), or once each has waited its longest (shell/tossQueue.ts).
   */
  function sendWaitingTosses(view: GameView): void {
    // The ordinary toss timeout can elapse while easing out of a corner. Wait
    // for a room draw before handing the sim a camera for the flight.
    if (returningToRoom) return;
    for (const { toy, to } of tosses.due(tossTime, view.tossViewReady(), curr.toys)) sendToss(view, toy, to);
  }

  /** Progress joined in from elsewhere: dress each dog as the save now says, and redraw the HUD. */
  function progressArrived(): void {
    const now = new Date();
    for (const pack of loaded?.packs ?? []) loaded?.view.setOutfit(pack.id, outfitOf(pack), now);
    refreshHud(frameTime);
  }

  const actions: GameActions = {
    setHudInsets(insets) {
      if (insets.topPx === hudInsets?.topPx && insets.bottomPx === hudInsets.bottomPx) return;
      hudInsets = insets;
      loaded?.view.setHudInsets?.(insets);
    },
    serveFood(food: FoodId = FOOD_IDS[0]) {
      intents.push({ kind: 'serve-food', food });
    },
    serveWater() {
      intents.push({ kind: 'serve-water' });
    },
    tossToy(toy: ToyId = DEFAULT_TOY) {
      if (curr.toys[toy]?.heldBy) return;
      leaveCloseUp();
      // A new moment begins: the line about the last one (a dog hoping for a taste as Care opened, a toy set
      // down, no clear spot for the toy tossed before) gives way at once, so the line never tells of
      // something no longer on screen while this toy flies and a dog goes after it.
      caption = null;
      const view = loaded && hud.peek().phase === 'ready' ? loaded.view : null;
      if (!view) {
        sendToss(view, toy, tossTarget());
        refreshHud(frameTime);
        return;
      }
      // Gate G2: judged in the view the camera stands still in (a short pause at most).
      tosses.ask({ toy, to: tossTarget() }, tossTime);
      sendWaitingTosses(view);
      refreshHud(frameTime);
    },
    choosingToy(choosing) {
      pickingToy = choosing;
      tosses.choosing(choosing);
    },
    call(dog) {
      intents.push({ kind: 'call', dog });
    },
    enterCloseUp,
    leaveCloseUp,
    pet(dog) {
      if (!ctx.packs.has(dog)) return;
      if (closeUpEnabled()) {
        if (stroke || waitingEntry?.kind === 'pet') return;
        if (hud.peek().tossViewActive) {
          waitingEntry = { kind: 'key', dog };
          return;
        }
        enterCloseUp(dog);
        if (hud.peek().closeUp !== dog) return;
      }
      intents.push({ kind: 'pet', dog, phase: petEnds.has(dog) ? 'move' : 'start', ...BUTTON_PET_STROKE });
      petEnds.set(dog, frameTime + BUTTON_PET_MS);
    },
    setOutfit(dog, choice) {
      if (!saves) return;
      const now = Date.now();
      saves.active().update((s) => chooseOutfit(s, dog, choice, now));
      loaded?.view.setOutfit(dog, choice, new Date(now));
      refreshHud(frameTime);
    },
    setWhoIsHome,
    careOpened() {
      intents.push({ kind: 'care-open' });
    },
    async exportSave() {
      const session = saves ?? await deps.saves;
      return session.real.exportBlob();
    },
    async importSave(file) {
      if (file.size > 2_000_000) throw new Error('This file is not a save copy.');
      const session = saves ?? await deps.saves;
      const revision = session.revision;
      const text = await file.text();
      if (session.revision !== revision) throw new Error('The selected save changed.');
      if (!(await session.importText(text))) throw new Error('This file is not a save copy.');
      if (session.revision !== revision) return;
      progressArrived();
    },
    retryLoad() {
      void load(packsAtHome());
    },
  };

  /** Dev cheats: each moves the session to the sandbox save first, and does nothing if it cannot. */
  const sandboxed = (): boolean => {
    saves?.enterSandbox();
    return saves?.inSandbox() ?? false;
  };

  function skipSeconds(seconds: number): void {
    if (!loaded || skipping || !sandboxed()) return;
    const total = Math.round(Math.min(MAX_SKIP_SECONDS, Math.max(0, seconds)) * SIM_HZ);
    const token = generation;
    let done = 0;
    skipping = true;
    const chunk = (): void => {
      if (token !== generation) {
        skipping = false;
        return;
      }
      const n = Math.min(SKIP_CHUNK_STEPS, total - done);
      for (let i = 0; i < n; i++) {
        curr = stepWorld(curr, [], ctx);
        consume(curr, true);
      }
      done += n;
      if (done < total) {
        setTimeout(chunk, 0);
        return;
      }
      prev = curr;
      skipping = false;
      refreshHud(frameTime);
    };
    chunk();
  }

  const dev: DevHooks = {
    world: () => curr,
    packs: () => loaded?.packs ?? [],
    view: () => (loaded && hud.peek().phase === 'ready' ? loaded.view : null),
    mind: (id) => {
      const dog = curr.dogs[id];
      return dog ? mindReadout(dog) : null;
    },
    patchDog(id, patch) {
      const dog = curr.dogs[id];
      if (!dog || !sandboxed()) return;
      curr = { ...curr, dogs: { ...curr.dogs, [id]: { ...dog, ...patch } } };
      refreshHud(frameTime);
    },
    setTimeScale(scale) {
      if (!sandboxed()) return;
      timeScale = Number.isFinite(scale) ? Math.min(8, Math.max(0, scale)) : 1;
    },
    skipSeconds,
    enterSandbox: () => saves?.enterSandbox(),
    inSandbox: () => saves?.inSandbox() ?? false,
    saveJson: () => JSON.stringify(saves?.active().current() ?? null, null, 2),
    resetSandbox: () => saves?.resetSandbox(),
  };

  return {
    actions,
    dev,
    start() {
      // A brief tab switch can begin and end between two animation frames.
      document.addEventListener('visibilitychange', () => { lastFrame = null; });
      setHud({ roster: rosterLabels() });
      void load(packsAtHome());
      requestAnimationFrame(frame);
    },
    applySettings,
    setPaused(next) {
      if (next !== paused) lastFrame = null;
      paused = next;
    },
    resize() {
      loaded?.view.resize();
    },
    progressArrived,
  };
}
