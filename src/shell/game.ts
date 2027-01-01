/**
 * The running game: one simulation, one 3D view and the save, driven by one animation-frame
 * loop. Everything here works from dog packs and sim state; no dog is named, so any roster
 * plays the same way.
 *
 * Loading rule (guardrail 3): the home is shown only once every dog at home has loaded; any
 * failure, a lost GPU context or a frame that cannot finish shows the calm "getting things
 * ready" retry instead, and the retry always draws on a fresh canvas. After a lost context the
 * game tries once by itself.
 * Time rule (guardrail 2): the simulation steps only while the page is visible, the home is on
 * screen and play is not paused (a phone held sideways), a few steps per frame at most, so time
 * away changes nothing.
 */
import type { Signal } from '@preact/signals';
import type { GameAudio } from '../audio';
import { GATE_SWITCHES, gateValue, RELEASE_SWITCHES, type GameFeatures } from '../config/gates';
import { prefersReducedMotion, type Settings } from '../config/settings';
import type { DevHooks } from '../dev/types';
import { rosterFor } from '../dogs/registry';
import type { DogId, DogPack, OutfitChoice } from '../dogs/types';
import { createGameView } from '../engine/gameView';
import { tossHolds } from '../engine/tossFrame';
import { createTossQueue } from './tossQueue';
import type { CloseUpStroke, GameView, Quality } from '../engine/types';
import type { HudInsets } from '../game/hudInsets';
import { FOOD_IDS, type FoodId, type ItemId, type ToyId } from '../game/ids';
import { attachGestures, type PetEnd } from '../input/gestures';
import { arrangeRoom, chooseOutfit, earn, outfitChoice, roomStamp } from '../save/apply';
import { withWallet } from '../save/wallet';
import { perchHeightAt, type HomeLayout } from '../scenes/home/layout';
import { arrange, buildLayout, validate, type Company } from '../scenes/home/arrangement';
import { homeFor } from '../scenes/home/roomSize';
import { ITEM_IDS, MAX_OWNED, type Arrangement } from '../game/items';
import { CLOSE_STAY_S, createWorld, endVisit, occupants, relayout, SIM_HZ, stepWorld } from '../sim';
import { mindReadout } from '../sim/readout';
import { usableCamera } from '../sim/tossPath';
import type { Intent, SimContext, TossCamera, Vec2, World } from '../sim/types';
import { createCaptionReader, stepCaption, type CaptionOptions, type StepCaption } from '../strings/captions';
import { en } from '../strings/en';
import type { GameActions, HudModel } from '../ui/types';
import { createArranging, ownsPiece, savedRoom, type Room } from './arranging';
import { MAX_FRAME_MS, tickClock } from './clock';
import { chipsFor, patchHud, pendingToysFor } from './hudModel';
import { lightingTime } from './lightingTime';
import { floorAim } from './toyAim';
import { FRESH_PACE, pace, type PaceState } from './pacing';
import { withPractice } from './practice';
import { createCareWriter } from './saveCare';
import { createRoomStrokes } from './roomStrokes';
import type { SaveSession } from './saveSession';
import { createShop } from './shop';

/** The HUD follows the simulation about ten times a second. */
const HUD_INTERVAL_MS = 100;
/** A caption stays up this long after the moment it describes. */
const CAPTION_MS = 5000;
/** Give a refill or toss answer time to be read. */
const ANSWER_HOLD_MS = 2500;
/** Dev "skip ahead" steps this many sim steps per task, so the page stays responsive. */
const SKIP_CHUNK_STEPS = 3000;
const MAX_SKIP_SECONDS = 3600;
/** The home loads again by itself at most this often, so a phone short of memory is not kept loading. */
const SELF_RETRY_GAP_MS = 60_000;
/** ...and at most this often while the page stays open: past that the calm retry stays for the player. */
const SELF_RETRIES = 3;
/** A room that waits for a dog to step aside looks again this often. The dog can be napping. */
const ROOM_LOOK_MS = 500;
const DEFAULT_TOY: ToyId = 'ball';
/** A pet from a button (keyboard, switch access) is one slow stroke along the back this long. */
const BUTTON_PET_MS = 1500;
/** How soon after coming closer a tap beside the dog counts as the way back, and one on the other dog as moving over. */
const CAME_CLOSER_MS = 600;
/** G20: both of its options bring the camera closer. */
const closeUpOn = (features: GameFeatures | undefined): boolean => (features?.['home.closeUp'] ?? 'room') !== 'room';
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
  /** G15. The saved room for a home that is loading, read once the save is open. None while its record is not complete. */
  readonly arrangement?: () => { readonly placed: Arrangement; readonly owned: Company['owned'] } | undefined;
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
  readonly layout: HomeLayout;
  readonly detach: () => void;
}

const sameRoom = (a: Arrangement, b: Arrangement): boolean => a.length === b.length && a.every((p) => b.some((q) =>
  p.piece === q.piece && p.copy === q.copy && p.turns === q.turns && p.cell.x === q.cell.x && p.cell.z === q.cell.z));

const emptyContext = (): SimContext => ({ packs: new Map(), layout: homeFor() });

export function createGame(deps: GameDeps): Game {
  const { hud, settings, audio } = deps;
  let generation = 0;
  let loaded: Loaded | null = null;
  /** Each choice in Gates as the home and its world last read it. */
  const played = new Map<string, string>();
  let saves: SaveSession | null = null;
  const saveCare = createCareWriter();
  const shop = createShop();
  let ctx = emptyContext();
  let curr: World = createWorld(ctx, { seed: 0, roster: [] });
  let prev = curr;
  let intents: Intent[] = [];
  let carry = 0;
  let lastFrame: number | null = null;
  /** The latest frame's timestamp: captions and the HUD follow frame time. */
  let frameTime = 0;
  /** A button toss waits for the camera in real milliseconds of active play, independent of dev speed or skips. */
  let tossTime = 0;
  let previousFrameWasSlow = false;
  let lastHud = -Infinity;
  let hudInsets: HudInsets | undefined;
  let timeScale = 1;
  let skipping = false;
  /** The next load draws on a fresh canvas: the last attempt failed or lost its GPU context. */
  let freshCanvasNext = false;
  /** The load whose graphics context went away and that may start again by itself, and when one last did. */
  let selfRetryFor: number | null = null;
  let selfRetryAt = -Infinity;
  let selfRetries = 0;
  let paused = false;
  let paceState: PaceState = FRESH_PACE;
  /** When each button pet ends, in frame time. */
  const petEnds = new Map<DogId, number>();
  let roomStrokes: ReturnType<typeof createRoomStrokes> | undefined;
  /** The hand on the dog in view, for how plainly it enjoys it (engine closeWag). */
  let closeStroke: CloseUpStroke | null = null;
  /** When the camera last set out for a dog, in frame time (G20). */
  let cameCloserAt = -Infinity;
  /** Back from a close view: the room is not drawn as its own again yet, so no toss is judged in it. */
  let easingBack = false;
  /** The last touch of the visit, in sim time: the stay lasts CLOSE_STAY_S from there. */
  let closeTouchAt = -Infinity;
  let musicStarted = false;
  type ShownCaption = StepCaption & { readonly until: number; readonly holdUntil: number };
  let caption: ShownCaption | null = null;
  /** The line about a bought piece, for its own visit alone. `shown` is set by the first frame that can show it. */
  let storageLine: { readonly visit: number; readonly text: string; shown?: ShownCaption } | null = null;
  /** The piece just bought, until the next frame brings it to hand (home.arrange). */
  let bought: { readonly visit: number; readonly id: ItemId; inHand: boolean } | null = null;
  let captionOptions: CaptionOptions = {};
  let readCaption = createCaptionReader();
  /** Care moments finished this visit (never saved); the HUD carries it for first-run cards. */
  let careMoments = 0;
  let applied: { quality: Quality; reducedMotion: boolean } | null = null;
  /** A scene drag continues independently when the Care drawer closes. */
  let aiming: ToyId | null = null;
  type TossRequest = Pick<Extract<Intent, { kind: 'toss-toy' }>, 'toy' | 'to' | 'aim'>;
  /** Tosses on their way to the sim, all in the ordinary follow view (gate G2 'home.tossView', shell/tossQueue.ts). */
  const tosses = createTossQueue<TossRequest>();

  void deps.saves.then((session) => {
    saves = session;
  });

  // --- Arranging the room (G15, home.arrange) ---

  /**
   * The plan of this visit's room size with nothing moved. Every arrangement starts from it. Read from the same
   * context as the arranged plan, so the two are always of one size, also while a home is loading.
   */
  const roomBase = () => homeFor(ctx.features);
  const roomOwned = () => (saves ? savedRoom(saves.active().current()).owned : {});
  /** Every dog this view has loaded. One who is out today can come home again without another load. */
  const radiiLoaded = () => (loaded?.packs ?? []).map((p) => p.radius);
  /**
   * A room is arranged for every dog who lives here, so it still fits when the others are home again.
   * One that already leaves no room for them all is arranged for the dogs this view has loaded.
   */
  let arrangedFor: { readonly layout: HomeLayout; readonly radii: readonly number[] } | null = null;
  function arrangeFor(layout: HomeLayout): readonly number[] {
    if (arrangedFor?.layout !== layout) {
      const radii = deps.packs().map((p) => p.radius);
      const fits = validate(roomBase(), layout.placed ?? [], { owned: roomOwned(), radii }).ok;
      arrangedFor = { layout, radii: fits ? radii : radiiLoaded() };
    }
    return arrangedFor.radii;
  }
  const company: Room['company'] = () => ({
    owned: roomOwned(), radii: arrangeFor(ctx.layout), current: ctx.layout, ...occupants(curr, ctx.packs),
  });
  const arranging = createArranging({ get base() { return roomBase(); }, company, put: putRoom });
  /** What the last press during arranging was on. The tap that follows reads it. */
  let touched: ReturnType<NonNullable<GameView['pickPiece']>> | null = null;
  /** Whose record the room on screen was read from: a player, a guest or the sandbox. */
  let roomOf: readonly unknown[] = [];
  /** The saved room last looked at in that record, and whether it still waits for someone to step aside. */
  let roomSeen: unknown;
  let roomWaits = false;
  /** The room on screen is this record's: its own, or the usual one in place of a room it cannot show. */
  let roomIsOurs = false;
  let roomLookAt = 0;
  const recordNow = () => [saves?.active(), saves?.revision];

  /** Where the room is kept, once its whole record is here. A hold on purchases holds this too. */
  function roomStore() {
    if (!saves || loaded?.features['home.arrange'] !== 'on') return null;
    const store = saves.active();
    return store.walletBalance() === null ? null : store;
  }

  /** The sandbox of dev mode, for its sample pieces. */
  const sandboxRoom = () => (settings.value.devMode && saves?.inSandbox() ? roomStore() : null);

  /**
   * Reading has ended without the whole record: a newer version saved it, or this device could not open it.
   * A sandbox over such a record is held as well. False while a record is still on its way.
   */
  function recordHeldBack(): boolean {
    if (!saves || loaded?.features['home.arrange'] !== 'on') return false;
    const { real } = saves;
    const ended = real.walletBalance() !== null || !!real.unavailableReason.peek() || real.writeFailed.peek();
    return ended && saves.active().walletBalance() === null;
  }

  /** The dogs, toys and everything under way carry on in the new plan. */
  function useLayout(next: HomeLayout): void {
    if (!loaded || next === ctx.layout) return;
    const from = ctx.layout;
    ctx = { ...ctx, layout: next };
    loaded = { ...loaded, layout: next };
    curr = relayout(curr, from, ctx);
    loaded.view.setLayout?.(next);
  }

  const toyOnItsWay = () => Object.values(curr.toys).some((toy) => toy?.inFlight);

  /**
   * The whole list or none of it: checked against everyone in the room now, kept, then shown. Only ever a
   * change to the room this record holds: keepUp runs before each step, and one still waiting to be shown holds it.
   */
  function putRoom(placed: Arrangement): ReturnType<Room['put']> {
    const store = roomStore();
    if (!store || roomWaits) return 'notReady';
    // Only for a moment: a toy on its way could cross the piece.
    if (toyOnItsWay()) return 'in-use';
    const check = arrange(roomBase(), placed, company());
    if (!check.ok) return check.reason;
    const list = check.layout.placed ?? [];
    const stamp = roomStamp(store.current(), Date.now());
    store.update((s) => arrangeRoom(s, list, stamp));
    if (!sameRoom(savedRoom(store.current()).placed, list)) return 'notReady';
    // Ask for the write now, in case the page closes soon. A waiting retry keeps its own delay.
    if (!store.unavailableReason.peek() && !store.writeFailed.peek()) void store.flush();
    useLayout(check.layout);
    return null;
  }

  /**
   * The room follows the record, before every step and refresh. Another record (a player, the guest, the
   * sandbox) closes the tray first, so nothing arranged for one is ever kept for the other. Within a
   * record, a room that arrives from another device or tab, or a loaded copy, is shown once nobody is in
   * its way. With the tray open it stays open, and the next step builds on the room that arrived.
   *
   * Nobody sees the room of the record before theirs. One held back, or whose room does not fit this home or
   * has to wait, shows the usual room as a load does, and is followed once it can be. While a record is only
   * still opening, the room stays as it is.
   */
  function keepUp(): void {
    const record = recordNow();
    if (record.some((part, i) => part !== roomOf[i])) {
      roomOf = record;
      roomSeen = undefined;
      roomWaits = false;
      roomIsOurs = false;
      stopArranging();
    }
    const save = roomStore()?.current();
    if (!save && (roomIsOurs || !recordHeldBack())) return;
    const placement = save ? withWallet(save).placement : null;
    if (placement === roomSeen && (!roomWaits || frameTime < roomLookAt)) return;
    roomSeen = placement;
    roomWaits = false;
    const rosters = [deps.packs().map((p) => p.radius), radiiLoaded()];
    const fitting = (list: Arrangement) => rosters.find((all) => validate(roomBase(), list, { owned: roomOwned(), radii: all }).ok);
    let placed: Arrangement = placement?.placed ?? [], radii = fitting(placed);
    if (!radii) {
      // It stays in the save. A room of this record's own that is already on screen stays as well.
      if (roomIsOurs) return;
      placed = [];
      radii = rosters[0];
    }
    if (sameRoom(placed, ctx.layout.placed ?? [])) {
      roomIsOurs = true;
      return;
    }
    const now = { ...company(), radii };
    const check = toyOnItsWay() ? null : arrange(roomBase(), placed, now);
    // A toy can lie in its way for a while. An arriving record has the usual room until then, if that is clear.
    const usual = check && !check.ok && !roomIsOurs ? arrange(roomBase(), [], now) : check;
    if (usual?.ok) {
      useLayout(usual.layout);
      roomIsOurs = true;
      arranging.follow();
    }
    if (!check?.ok) {
      roomWaits = true;
      roomLookAt = frameTime + ROOM_LOOK_MS;
    }
  }

  const mayArrange = (): boolean => {
    const store = roomStore();
    return !!store && !roomWaits && ownsPiece(savedRoom(store.current()));
  };

  function arrangingHud(): Partial<HudModel> {
    if (loaded?.features['home.arrange'] !== 'on') return {};
    keepUp();
    if (arranging.open) arranging.refresh();
    loaded.view.markPlaces?.(arranging.marks());
    return { canArrange: mayArrange(), arranging: arranging.view() };
  }

  /**
   * A piece just bought comes to hand on the first frame after the shop has closed, so focus and the live
   * region are the home's again, and only in the visit it was bought in. The tray then says where it is in
   * place of the storage line, which stays for a piece that cannot come out.
   */
  function bringBought(): void {
    const piece = bought, session = shopSession();
    bought = null;
    if (!piece || !session || shop.read(session).visit !== piece.visit) return;
    actions.arrange({ kind: 'open', bring: piece.id });
    if (hud.peek().arranging?.held?.piece !== piece.id) return;
    piece.inHand = true;
    storageLine = null;
  }

  /** A home that loads again, or with someone else in it, starts without it. The next refresh offers it afresh. */
  function stopArranging(): void {
    if (arranging.open) loaded?.view.markPlaces?.(null);
    arranging.close();
    touched = null;
    // It depends on who lives here and on what the record owns, as well as on the plan.
    arrangedFor = null;
    setHud({ canArrange: false, arranging: null });
  }

  const actionsForRoom: Pick<GameActions, 'arrange'> = {
    arrange(step) {
      if (loaded?.features['home.arrange'] !== 'on' || hud.peek().phase !== 'ready') return;
      keepUp();
      if (step.kind === 'open' && !arranging.open) {
        if (!mayArrange()) return;
        if (hud.peek().closeUp) actions.leaveCloseUp();
        aiming = null;
        touched = null;
        // Everyone free to come is called over. A nap, a meal or a drink goes on.
        for (const id of curr.order) {
          const dog = curr.dogs[id]!;
          if (dog.posture !== 'nap' && dog.action !== 'eat' && dog.action !== 'drink') intents.push({ kind: 'call', dog: id });
        }
      }
      arranging.step(step);
      refreshHud(frameTime);
    },
  };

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

  /** G14. Both switches, read as the home loads. With either off there is no reading and nothing to buy. */
  const shopSession = (): SaveSession | null =>
    loaded?.features['economy.wallet'] === 'on' && loaded.features['economy.shop'] === 'on' ? saves : null;

  /** A write can end in another visit, on a hidden page or behind the rotate note. Only a frame starts the line's time. */
  function tellStorage(now: number, visit: number | undefined, onFrame: boolean): void {
    if (!storageLine) return;
    if (storageLine.visit !== visit) {
      if (storageLine.shown && caption === storageLine.shown) caption = null;
      storageLine = null;
    } else if (onFrame && !storageLine.shown) {
      caption = storageLine.shown = {
        text: storageLine.text, kind: 'answer', until: now + CAPTION_MS, holdUntil: now + ANSWER_HOLD_MS,
      };
    }
  }

  function refreshHud(now: number, onFrame = false): void {
    lastHud = now;
    const session = shopSession();
    const reading = session && shop.read(session);
    tellStorage(now, reading?.visit, onFrame);
    if (caption && now >= caption.until) caption = null;
    const text = readCaption(caption);
    const pendingToys = pendingToysFor(curr, tosses.pending);
    setHud({
      ...arrangingHud(),
      ...(reading && { shop: reading }),
      dogs: chipsFor(curr, ctx.packs, outfitOf), caption: text, careMoments, pendingToys,
      tossViewActive: aiming !== null || pendingToys.length > 0 || tossHolds(curr),
    });
  }

  /** Every step's events: progress for the save, sounds, and a caption for moments worth one. */
  function consume(world: World, quiet: boolean): void {
    const { events, playerCare } = world;
    if (saves && (world.playerCareKinds || events.length)) saveCare(saves.active(), world);
    // A pickup can come and go between draws, including while skipping ahead.
    for (const event of events) if (event.kind === 'pickup') {
      if (aiming === event.toy) aiming = null;
      tosses.pickedUp(event.toy);
      // A sandbox skip can reach pickup before an already dispatched toss gets its first step.
      intents = intents.filter((intent) => intent.kind !== 'toss-toy' || intent.toy !== event.toy);
      lastHud = -Infinity;
    }
    if (quiet) return;
    careMoments += playerCare ?? 0;
    for (const event of events) if (event.kind === 'cue') audio.play(event.cue, event.dog !== null);
    // One line a step: an answer to the player first, and a passing moment never covers one at once.
    const line = stepCaption(events, nameOf, captionOptions);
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
  function startWorld(packs: readonly DogPack[], features: GameFeatures, layout: HomeLayout): void {
    stopArranging();
    if (hudInsets) loaded?.view.setHudInsets?.(hudInsets);
    const devMode = settings.peek().devMode;
    // G1 habit lines wait on the owner's read. Each world checks that choice again.
    for (const key of ['captions.newHabits', 'dogs.newMoods']) played.set(key, gateValue(key, devMode));
    // G29 wording stays with the view until reload.
    captionOptions = {
      newHabitLines: played.get('captions.newHabits') === 'shown',
      varied: features['captions.variety'] === 'varied',
    };
    tosses.clear();
    aiming = null;
    tossTime = 0;
    previousFrameWasSlow = false;
    // A Pet key belongs to the home it was pressed in: its end must not reach a hand's stroke here.
    petEnds.clear();
    easingBack = false;
    // A reused view can still send earlier pointer ends.
    roomStrokes?.changeHome(petEnds.keys());
    syncStrokePause();
    ctx = {
      packs: new Map(packs.map((p) => [p.id, p])),
      layout,
      features: withPractice(features, packs, () => saves?.active().current()),
      // G1 keeps the shy and mischievous reading on hold until the owner confirms it.
      newMoods: played.get('dogs.newMoods') === 'proposed',
    };
    curr = createWorld(ctx, { seed: deps.seed(), roster: packs.map((p) => p.id) });
    prev = curr;
    carry = 0;
    caption = null;
    readCaption = createCaptionReader();
    intents = curr.order.map((dog) => ({ kind: 'call', dog }));
  }

  function teardown(): void {
    if (!loaded) return;
    stopArranging();
    loaded.detach();
    loaded.view.dispose();
    loaded = null;
  }

  async function load(packs: readonly DogPack[]): Promise<void> {
    const token = ++generation;
    teardown();
    applied = null;
    storageLine = null;
    bought = null;
    const devMode = settings.peek().devMode;
    for (const { key } of GATE_SWITCHES) played.set(key, gateValue(key, devMode));
    // Read once per view. A change in Gates applies on reload, including after a roster change.
    const features: GameFeatures = Object.freeze(Object.fromEntries(
      RELEASE_SWITCHES.map(({ key }) => [key, gateValue(key, devMode)]),
    ));
    setHud({
      phase: 'loading', progress: 0, dogs: [], caption: null, roster: rosterLabels(), features, closeUp: null,
      // The next refresh reads the shop again if both switches are still on.
      ...(hud.peek().shop && { shop: null }),
    });
    const canvas = freshCanvasNext ? deps.freshCanvas() : deps.canvas();
    freshCanvasNext = false;
    // The view is built with these, and they are recorded as applied: anything that changes
    // while the home loads is applied once it is ready.
    // An arranged room opens as it was left, so its record is read first.
    if (features['home.arrange'] === 'on') {
      await deps.saves;
      if (token !== generation) return;
    }
    const room = features['home.arrange'] === 'on' ? deps.arrangement?.() : undefined;
    // The one this home opens with. A later one, or another record, is followed in play.
    roomOf = recordNow();
    roomSeen = room && saves ? withWallet(saves.active().current()).placement : undefined;
    roomWaits = false;
    roomIsOurs = true;
    const layout = buildLayout(homeFor(features), room?.placed ?? [], { owned: room?.owned, radii: packs.map((p) => p.radius) }, features);
    const quality = deps.quality();
    const reducedMotion = prefersReducedMotion(settings.peek().reducedMotion);
    const search = typeof location === 'undefined' ? '' : location.search;
    let view: GameView;
    try {
      view = await createGameView(canvas, packs, {
        quality,
        reducedMotion,
        features,
        layout,
        lightingTime: () => lightingTime(settings.peek().keepDaytime, settings.peek().devMode, search),
        toyInHand: features['play.dragToss'] === 'drag' ? toyInHand : undefined,
        onProgress: (fraction) => {
          if (token === generation) setHud({ progress: Math.round(fraction * 100) / 100 });
        },
        onContextLost: () => {
          if (token !== generation) return;
          freshCanvasNext = true;
          setHud({ phase: 'retry', closeUp: null });
          selfRetryFor = token;
          // A moment later: the engine is still telling its listeners about the context.
          queueMicrotask(retryOnceIfSeen);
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
    // The context can go away while the save opens: the calm retry is already on screen, so it stays.
    if (token !== generation || freshCanvasNext) {
      view.dispose();
      return;
    }
    saves = session;
    // While arranging, the floor and everything on it answers for the room. The dogs still feel every touch.
    // Close to a dog, everything that is not a dog is the way back (G20).
    const target: Pick<GameView, 'pick'> = features['home.arrange'] === 'on' || closeUpOn(features) ? {
      pick(x, y) {
        const under = view.pick(x, y);
        if (under.kind === 'dog') return under;
        if (hud.peek().closeUp) return { kind: 'floor', at: ctx.layout.player };
        if (!arranging.open) return under;
        touched = view.pickPiece?.(x, y) ?? null;
        // The bowls and the sofa stay put. The rug under them was not meant.
        if (touched && under.kind === 'prop' && under.prop !== 'toy-basket') touched = { ...touched, piece: null };
        return { kind: 'floor', at: touched?.at ?? ctx.layout.player };
      },
    } : view;
    const detach = attachGestures(canvas, target, gesture, features['play.dragToss'] === 'drag' ? {
      aiming(toy) {
        aiming = toy && canAim(toy) ? toy : null;
        refreshHud(frameTime);
      },
      floorAt: (x, y, flick) => floorAim(ctx.layout, view.tossCamera(), canvas.getBoundingClientRect(), x, y, flick),
    } : undefined);
    loaded = { packs, view, features, layout, detach };
    applied = { quality, reducedMotion };
    applySettings(settings.peek());
    // A fold or a resize while the home was loading had no view to reach.
    view.resize();
    paceState = FRESH_PACE;
    petEnds.clear();
    roomStrokes = features['home.roomWag'] === 'wag' ? createRoomStrokes() : undefined;
    const now = new Date();
    for (const pack of packs) view.setOutfit(pack.id, outfitOf(pack), now);
    startWorld(packs, features, layout);
    setHud({ phase: 'ready', progress: 1 });
    refreshHud(frameTime);
    if (!musicStarted) {
      musicStarted = true;
      audio.startMusic(new Date());
    }
    deps.onReady(packs);
  }

  /**
   * A graphics context that went away gets one automatic retry, now or once the page can be seen.
   * Again within a minute, after SELF_RETRIES of them, or when that load does not finish, the calm
   * retry stays for the player.
   */
  function retryOnceIfSeen(): void {
    if (selfRetryFor === null || document.hidden) return;
    const current = selfRetryFor === generation;
    selfRetryFor = null;
    const now = Date.now();
    if (!current || selfRetries >= SELF_RETRIES || Math.abs(now - selfRetryAt) < SELF_RETRY_GAP_MS) return;
    selfRetryAt = now;
    selfRetries += 1;
    void load(packsAtHome());
  }

  function toyInHand(toy: ToyId): boolean {
    return aiming === toy || !!tosses.first(toy)?.aim || !!curr.toys[toy]?.asked?.aim;
  }

  // Begin only from rest. If the toy is nosed aside during a drag, accept the lift
  // and let the queue wait for it to settle. A throw already in sight keeps its turn.
  function canAim(toy: ToyId, lifting = false): boolean {
    const state = curr.toys[toy];
    // While the room is arranged a finger on the floor is for the room.
    return ctx.features?.['play.dragToss'] === 'drag' && hud.peek().phase === 'ready' && !hud.peek().closeUp && !easingBack && !arranging.open &&
      !!state && !state.heldBy && (!state.inFlight || (lifting && !state.sight)) && !state.then && !state.asked && !tosses.pending(toy) &&
      perchHeightAt(ctx.layout, state.pos) === 0;
  }

  function syncStrokePause(): void {
    roomStrokes?.setPaused(paused || document.hidden || timeScale === 0 || skipping);
  }

  /** A gesture opens no UI (G3). The room observes the same input, without changing the sim intent. */
  function gesture(intent: Intent, end?: PetEnd, source: 'hand' | 'key' = 'hand'): void {
    if (intent.kind === 'toss-toy') {
      if (intent.aim && intent.toy === aiming && canAim(aiming, true)) askForToss(aiming, intent.aim);
      return;
    }
    if (arranging.open && intent.kind === 'tap-floor') {
      // A tap read in a room that has just been closed goes nowhere.
      keepUp();
      if (touched) arranging.tap(touched);
      touched = null;
      refreshHud(frameTime);
      return;
    }
    const subject = hud.peek().closeUp;
    if (subject && (intent.kind === 'tap-floor' || (intent.kind === 'tap-dog' && intent.dog !== subject))) {
      // A tap beside the dog is the way back, and one on the other dog moves over. A second quick tap of the one that
      // came closer is neither: the dog has moved from under the finger meanwhile.
      if (frameTime - cameCloserAt < CAME_CLOSER_MS) return;
      if (intent.kind === 'tap-floor') {
        leaveCloseUp();
        return;
      }
    }
    // Strokes are for the dog in view. Only the end of one begun in the room still goes to the other dog.
    if (subject && intent.kind === 'pet' && intent.dog !== subject && intent.phase !== 'end') return;
    if (subject && intent.kind === 'pet' && intent.dog === subject) {
      // The dog has gone on with its own plans meanwhile: the stay begins again with this hand.
      if (intent.phase !== 'end' && curr.t - closeTouchAt >= CLOSE_STAY_S - 1) intents.push({ kind: 'attend', dog: subject });
      closeTouchAt = curr.t;
      closeStroke = intent.phase === 'end' ? null : { strokeSpeed: intent.strokeSpeed, source: source === 'key' ? 'key' : 'pointer' };
    }
    // The camera wait already measures active milliseconds independently of dev speed.
    if (intent.kind === 'pet') roomStrokes?.pet(intent, tossTime, end, curr.tick + 1, source);
    intents.push(intent);
    // Only a tap comes closer, so nobody is pulled in by accident. (The answer of 2026-12-20 had the start of a stroke do
    // so too; the owner's words of 2026-12-31 speak of tapping. G20's card asks.)
    if (intent.kind === 'tap-dog' && intent.dog === subject) {
      // A tap on the dog in view begins its stay again, as a stroke does.
      intents.push({ kind: 'attend', dog: subject });
      closeTouchAt = curr.t;
    } else if (intent.kind === 'tap-dog') enterCloseUp(intent.dog);
  }

  /** G20 home.closeUp: the camera comes close to one dog. What the dog is on its way to, it finishes first (sim settleWithPlayer). */
  function enterCloseUp(dog: DogId): void {
    const now = hud.peek();
    if (arranging.open || !closeUpOn(ctx.features) || now.phase !== 'ready' || now.tossViewActive || now.closeUp === dog || !ctx.packs.has(dog)) return;
    roomStrokes?.setCloseUp(true);
    // Moving over from the other dog ends that visit, as Back does.
    if (now.closeUp) visitOver();
    easingBack = false;
    cameCloserAt = frameTime;
    closeTouchAt = curr.t;
    closeStroke = null;
    setHud({ closeUp: dog });
    intents.push({ kind: 'attend', dog });
  }

  /** The visit is over for the dogs too, also one that would only begin with the next step. */
  function visitOver(): void {
    intents = intents.filter((intent) => intent.kind !== 'attend');
    curr = endVisit(curr);
  }

  function leaveCloseUp(): void {
    if (!hud.peek().closeUp) return;
    roomStrokes?.setCloseUp(false);
    easingBack = true;
    visitOver();
    setHud({ closeUp: null });
  }

  /** Ends button pets whose stroke is done. */
  function endButtonPets(now: number): void {
    for (const [dog, end] of petEnds) {
      if (now < end) continue;
      petEnds.delete(dog);
      gesture({ kind: 'pet', dog, phase: 'end', ...BUTTON_PET_STROKE }, 'lift', 'key');
    }
  }

  /** Draws when the pacer says a draw is due: about 60 a second at most, whatever the display. */
  function draw(view: GameView, from: World, to: World, alpha: number, now: number): void {
    const paced = pace(paceState, now);
    paceState = paced.state;
    if (!paced.draw) return;
    // Readiness describes the last draw. A skipped frame must never count as a camera at rest.
    // While the room is arranged the view shows the whole floor. A toss never asks for that.
    const ask = arranging.open ? 'widen' : tosses.cameraAsk();
    view.askTossView(ask);
    const subject = hud.peek().closeUp;
    const lifts = roomStrokes?.takeLifts(to.tick);
    if (lifts && subject === null) view.render(from, to, alpha, subject, null, lifts);
    else if (subject !== null && closeStroke) view.render(from, to, alpha, subject, closeStroke);
    else view.render(from, to, alpha, subject);
    // The way back is over once the close view has gone. With a throw on its way the room is still aimed through as it
    // was before the visit until its camera rests, so a hand waits for that too.
    if (easingBack && (view.tossViewReady() || (ask === 'follow' && view.closeViewDone?.()))) easingBack = false;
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
    if (bought) bringBought();
    // Let the picker offer a toy again as soon as the last waiting choice has an answer.
    if (now - lastHud >= HUD_INTERVAL_MS
      || hud.peek().pendingToys?.some((toy) => !tosses.pending(toy) && !curr.toys[toy]?.asked)) refreshHud(now, true);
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
    visitOver();
    setHud({ phase: 'retry', closeUp: null });
  }

  function frame(now: number): void {
    requestAnimationFrame(frame);
    const elapsed = lastFrame === null ? 0 : now - lastFrame;
    frameTime = now;
    if (!loaded || hud.peek().phase !== 'ready' || document.hidden || paused) {
      syncStrokePause();
      lastFrame = null;
      return;
    }
    // A hidden frame can be the only notice of an interruption. Resume with a fresh contact.
    if (lastFrame === null) syncStrokePause();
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
      startWorld(next, loaded.features, loaded.layout);
      refreshHud(frameTime);
      return;
    }
    void load(next);
  }

  /** A spot on the open floor in front of the player, a little different every time. */
  function tossTarget(): Vec2 {
    const { floor } = ctx.layout;
    const x = floor.minX * 0.6 + (floor.maxX - floor.minX) * 0.6 * deps.random();
    const z = floor.minZ * 0.5 + (0.3 - floor.minZ * 0.5) * deps.random();
    return { x, z };
  }

  function askForToss(toy: ToyId, aim?: Vec2): void {
    if (curr.toys[toy]?.heldBy) return;
    leaveCloseUp();
    // A keyboard choice can arrive while the pointer is still down on this toy.
    if (!aim && aiming === toy) aiming = null;
    // Keep the new moment clear for its own caption. Both paths use the same clearance check.
    caption = null;
    const view = loaded && hud.peek().phase === 'ready' ? loaded.view : null;
    const toss = aim ? { toy, to: aim, aim } : { toy, to: tossTarget() };
    if (view) {
      tosses.ask(toss, tossTime);
      sendWaitingTosses(view);
    } else if (!aim) sendToss(toss);
    refreshHud(frameTime);
  }

  /** Hands a toss to the sim, judged in the view as last drawn (sim TossCamera). */
  function sendToss(toss: TossRequest, camera?: TossCamera): void {
    intents.push({ kind: 'toss-toy', ...toss, ...(camera ? { camera } : {}) });
  }

  /**
   * Gate G2: a released drag goes with the next step in any usable view. A button toss waits for the
   * camera to rest, or until it has waited its longest (shell/tossQueue.ts).
   */
  function sendWaitingTosses(view: GameView): void {
    if (easingBack) return;
    // A fold after release can briefly leave no usable view. Only a drag waits for the
    // next one, however long that takes. Judge the throw in the very view that passed the check.
    let sampled: TossCamera | undefined;
    const camera = () => hud.peek().phase === 'ready' ? (sampled ??= view.tossCamera()) : undefined;
    const due = tosses.due(tossTime, view.tossViewReady(), curr.toys, () => usableCamera(camera()));
    for (const toss of due) sendToss(toss, camera());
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
      askForToss(toy);
    },
    // The view no longer changes while a toy is chosen (gate G2 'home.tossView').
    choosingToy() {},
    call(dog) {
      intents.push({ kind: 'call', dog });
    },
    enterCloseUp,
    leaveCloseUp,
    pet(dog) {
      if (!ctx.packs.has(dog)) return;
      enterCloseUp(dog);
      gesture({ kind: 'pet', dog, phase: petEnds.has(dog) ? 'move' : 'start', ...BUTTON_PET_STROKE }, undefined, 'key');
      petEnds.set(dog, frameTime + BUTTON_PET_MS);
    },
    setOutfit(dog, choice) {
      if (!saves) return;
      const now = Date.now();
      saves.active().update((s) => chooseOutfit(s, dog, choice, now));
      loaded?.view.setOutfit(dog, choice, new Date(now));
      refreshHud(frameTime);
    },
    buyPiece(offer) {
      const session = hud.peek().phase === 'ready' ? shopSession() : null;
      if (!session) return false;
      const home = generation, piece = { visit: offer.visit, id: offer.id, inHand: false };
      const accepted = shop.buy(session, offer, () => {
        if (home !== generation || piece.inHand || shop.read(session).visit !== offer.visit) return;
        // The next frame shows the line, once the sheet has closed and its live region with it.
        storageLine = { visit: offer.visit, text: en.shop.inStorage(en.items[offer.id]) };
        lastHud = -Infinity;
      });
      if (!accepted) {
        refreshHud(frameTime);
        return false;
      }
      if (loaded?.features['home.arrange'] === 'on') bought = piece;
      return true;
    },
    ...actionsForRoom,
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
    syncStrokePause();
    const chunk = (): void => {
      if (token !== generation) {
        skipping = false;
        syncStrokePause();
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
      syncStrokePause();
      refreshHud(frameTime);
    };
    chunk();
  }

  // Only the in-memory copy offers a sample credit. It never records a care event.
  const walletSandbox = () => {
    if (!settings.value.devMode || loaded?.features['economy.wallet'] !== 'on' || !saves?.inSandbox()) return null;
    // Follow the source while the Save tab is open, including a hold between two visits to the tab.
    const real = saves.real;
    if (real.status.value === 'opening' || real.unavailableReason.value === 'separate') return null;
    const store = saves.active();
    const available = store.walletBalance();
    return available === null ? null : { store, available };
  };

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
      syncStrokePause();
    },
    skipSeconds,
    enterSandbox: () => saves?.enterSandbox(),
    inSandbox: () => saves?.inSandbox() ?? false,
    saveJson: () => JSON.stringify(saves?.active().current() ?? null, null, 2),
    sandboxWallet() {
      const sample = walletSandbox();
      if (!sample) return null;
      const save = sample.store.current();
      return { earned: save.schema === 2 ? save.earned : 0, available: sample.available };
    },
    tryWalletMeal() {
      const store = walletSandbox()?.store;
      if (!store) return false;
      const before = store.current();
      const now = Date.now();
      store.update((save) => earn(save, ['meal'], now));
      const after = store.current();
      return after.schema === 2 && after.earned > (before.schema === 2 ? before.earned : 0);
    },
    async saveKept() {
      try {
        return (await (saves ?? await deps.saves).flushDurable()).ok;
      } catch {
        return false;
      }
    },
    saveWaits() {
      if (!saves?.hasUnsavedChanges()) return null;
      return saves.real.unavailableReason.value ? 'visit' : 'write';
    },
    playsChoices: () => [...played].every(([key, option]) => gateValue(key, true) === option),
    canTryPieces: () => sandboxRoom() !== null,
    tryPieces() {
      const store = sandboxRoom();
      if (!store) return false;
      const count = () => ITEM_IDS.reduce((sum, id) => sum + (savedRoom(store.current()).owned[id]?.count ?? 0), 0);
      const before = count();
      store.update((save) => {
        const wallet = withWallet(save);
        const more = ITEM_IDS.map((id) => [id, { ...(wallet.owned[id] ?? { paid: 0 }), count: Math.min(MAX_OWNED, (wallet.owned[id]?.count ?? 0) + 1) }]);
        return { ...wallet, owned: { ...wallet.owned, ...Object.fromEntries(more) } };
      });
      refreshHud(frameTime);
      return count() > before;
    },
    resetSandbox: () => saves?.resetSandbox(),
  };

  return {
    actions,
    dev,
    start() {
      // A brief tab switch can begin and end between two animation frames.
      document.addEventListener('visibilitychange', () => {
        lastFrame = null;
        syncStrokePause();
        retryOnceIfSeen();
      });
      setHud({ roster: rosterLabels() });
      void load(packsAtHome());
      requestAnimationFrame(frame);
    },
    applySettings,
    setPaused(next) {
      if (next !== paused) lastFrame = null;
      paused = next;
      syncStrokePause();
    },
    resize() {
      loaded?.view.resize();
    },
    progressArrived,
  };
}
