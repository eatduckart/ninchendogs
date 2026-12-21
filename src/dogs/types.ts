/**
 * Dog packs. Every dog in the game is data that systems read through these types.
 *
 * Rules (see docs/LOKI.md and AGENTS.md):
 * - Nothing outside src/dogs/<id>/ names a specific dog. Systems take a DogPack and ask
 *   for logical actions; they never use clip names.
 * - Adding a dog = a new folder src/dogs/<id>/ with its pack, its assets under
 *   public/dogs/<id>/, and one line in src/dogs/registry.ts.
 * - Every pack obeys the same gentle content rules (guardrails 1-4): no binding may carry a
 *   banned content tag, and only the allowlisted moods exist.
 */
import type { FoodId, SpotId, ToyId, WantId } from '../game/ids';

export type DogId = string;

/** Logical actions any dog may be asked to show. Append-only. */
export const ACTION_IDS = [
  // locomotion loops
  'idle', 'walk', 'trot', 'run', 'carry',
  // postures (enter, hold, exit)
  'sit', 'lie', 'nap', 'belly_up',
  // loops
  'sniff', 'eat', 'drink', 'chew', 'petted', 'play_bounce', 'wag',
  // one-shots
  'greet', 'look_around', 'pickup', 'drop', 'bark', 'shake_off', 'yawn', 'stretch', 'blink',
] as const;
export type ActionId = (typeof ACTION_IDS)[number];

/** Every pack must bind these directly (no fallback). */
export const REQUIRED_ACTIONS: readonly ActionId[] = ['idle', 'walk', 'sit', 'lie', 'eat', 'greet'];

/** Where an unbound action falls back to. resolveAction() follows these until it finds a binding. */
export const ACTION_FALLBACKS: Readonly<Partial<Record<ActionId, ActionId>>> = {
  trot: 'walk', run: 'trot', carry: 'walk',
  nap: 'lie', belly_up: 'lie',
  drink: 'eat', chew: 'eat',
  sniff: 'idle', petted: 'idle', play_bounce: 'idle', wag: 'idle',
  look_around: 'idle', pickup: 'idle', drop: 'idle', bark: 'idle',
  shake_off: 'idle', yawn: 'idle', stretch: 'idle', blink: 'idle',
};

/**
 * The only moods that exist (guardrail 2). There is deliberately no sad, scared, hurt,
 * unwell, lonely or guilty mood anywhere in the game. Append-only.
 * shy: gently reserved, watching from a little way off and coming over slowly; never cowering.
 * mischievous: bright and playful, slipping off with a toy or dodging in fun.
 */
export const MOOD_IDS = [
  'happy', 'excited', 'curious', 'focused', 'content', 'proud', 'playful',
  'sleepy', 'bored', 'puzzled', 'watchful', 'shy', 'mischievous',
] as const;
export type MoodId = (typeof MOOD_IDS)[number];

/** Honest descriptions of what a clip shows. Used by the contract test and the review checklist. */
export const CONTENT_TAGS = ['calm', 'active', 'rest', 'eyes-closed', 'social', 'food', 'play', 'vocal'] as const;
/** Any binding carrying one of these fails the pack contract test, for every dog. */
export const BANNED_TAGS = ['hurt', 'sick', 'scared', 'distress', 'sad', 'scolded', 'limp', 'dead', 'cower'] as const;
export type ContentTag = (typeof CONTENT_TAGS)[number] | (typeof BANNED_TAGS)[number];

/** One authored clip inside the pack's GLB, by its exact animation-group name. */
export interface ClipRef {
  readonly clip: string;
  readonly seconds: number;
}

/**
 * How a dog meets a bowl for its meal (and its drink): the final pose is measured from its eat clip,
 * so the muzzle lands over the food rather than the rim.
 */
export interface MealFit {
  /**
   * Distance from the bowl centre to the dog's origin in the final eating (and drinking) pose, in
   * metres. Measured from the eat clip's muzzle reach; it lies inside the bowl's navigation circle,
   * so the dog reaches it by a short straight glide in from just outside.
   */
  readonly reachM: number;
  /** The eat clip aims the head itself: while it plays, the gaze layer eases out, and eases back in afterwards. */
  readonly clipAimsHead: boolean;
}

/** G23. The pace of this pack's drinks when the lively bowl is selected. */
export interface DrinkFit {
  /** Rise in the drink want per minute of active play, at most WANT_CAP / 5. */
  readonly wantPerMinute: number;
  /** Seconds from the first sip, ordered within 1 to 8, with time for a full loop. */
  readonly visitSeconds: readonly [shortest: number, longest: number];
  /** Fraction of a full bowl per second of sipping. At most a third in the longest visit. */
  readonly bowlPerSecond: number;
}

export type ActionBinding =
  | { readonly kind: 'loop'; readonly clip: ClipRef; readonly metresPerSecond?: number; readonly tags: readonly ContentTag[] }
  | {
      readonly kind: 'once';
      readonly clip: ClipRef;
      /**
       * When the authored motion makes contact (a pickup's mouth closing on a toy, a drop's
       * release), in seconds from the clip's start. The sim hands the toy over then and the clip
       * plays on to its end. Default: the clip's end.
       */
      readonly contactSeconds?: number;
      readonly tags: readonly ContentTag[];
    }
  | {
      readonly kind: 'posture';
      readonly enter: ClipRef;
      readonly hold: ClipRef;
      readonly exit: ClipRef;
      readonly tags: readonly ContentTag[];
    };

/**
 * A procedural expression layered on top of whatever clip plays. Values are normalised
 * (-1..1 or 0..1); the engine maps them to bones for each rig profile and ignores
 * controls a rig lacks.
 */
export interface MoodPose {
  readonly earLift?: number; // -1 relaxed back .. 1 perked forward
  readonly headTilt?: number; // -1 .. 1 roll
  readonly headPitch?: number; // -1 down .. 1 up
  readonly tailHeight?: number; // -1 low .. 1 high (never tucked: floor at -0.5)
  readonly tailWag?: number; // 0 still .. 1 big wag
  readonly lidClose?: number; // 0 open .. 1 closed (sleepy only; breathing always continues)
  readonly blinkRate?: number; // multiplier, 1 = normal
  readonly breathRate?: number; // multiplier, 1 = normal
  readonly bounce?: number; // 0 still .. 1 a springy bob of the body (kept small: a little bounce)
}

/**
 * How a pack's skeleton was made. Nothing reads it to decide behaviour: every per-rig number the
 * engine needs is measured from the model's own bind pose or given by the pack's bones and morphs.
 * custom: a bespoke skeleton described entirely by this pack's own bones and morphs.
 * meshy-quadruped-v1: the shared Meshy quadruped skeleton, whose clips can be shared across packs.
 */
export type RigProfile = 'custom' | 'meshy-quadruped-v1';

/**
 * The phone budget for one dog (the plan's dogs pipeline): the shipped file, and the most
 * triangles it draws at once (its fullest outfit). The pack contract fails a pack above it,
 * unless the pack records a temporary allowance.
 */
export const PHONE_BUDGET = { bytes: 3 * 1024 * 1024, triangles: 25_000 } as const;

/**
 * A recorded, temporary allowance above PHONE_BUDGET. The pack contract fails above it and asks
 * for it to be lowered as soon as the model slims, so a model over budget can only shrink.
 */
export interface BudgetAllowance {
  readonly bytes: number;
  readonly triangles: number;
  /** Why the model is over budget for now, and which gate brings it back under. */
  readonly reason: string;
}

export interface DogModel {
  /** Served path under public/, e.g. "/dogs/<id>/model.glb". */
  readonly url: string;
  readonly sha256: string;
  readonly bytes: number;
  readonly triangles: number;
  /** Radians added to the model's yaw so its body faces -Z (the legacy rigs face -Z already). */
  readonly visualYaw: number;
  readonly heightM: number;
  readonly rig: RigProfile;
  /** Soft-cel coat grade, which lifts mid-tone fur; part of some dogs' approved look. */
  readonly coatGrade?: boolean;
  readonly budgetAllowance?: BudgetAllowance;
}

export interface RigBones {
  readonly root: string;
  readonly neck: string;
  readonly head: string;
  readonly jaw?: string;
  readonly earL?: string;
  readonly earR?: string;
  readonly tail?: readonly string[];
  readonly carrySocket?: string;
}

/**
 * Signs of life (guardrail 3) need two things from every model: a blink shape, and breathing.
 * A model with no breath shape breathes through the bone its neck hangs from (the chest).
 */
export interface RigMorphs {
  /**
   * Every target that closes the eyes in a blink, driven together (one name, or one per eye).
   * Required: the pack contract and the engine refuse a pack whose model has none. Bind
   * ActionId 'blink' as a 'once' to the authored blink clip when the model has one: every
   * procedural blink then replays its curves.
   */
  readonly blink?: readonly string[];
  /** The chest's breath shape; without one, the chest bone swells gently instead. */
  readonly breath?: string;
  /** Graded lid keys from slightly closed to nearly closed, mildest first, not including the blink keys. */
  readonly lids?: readonly string[];
}

export type OutfitChoice = 'seasonal' | 'none' | string;

/** Picks one tile of a palette atlas for a garment's base-colour texture. */
export interface OutfitPalette {
  /** The model's material whose base-colour texture holds the atlas. */
  readonly material: string;
  readonly uOffset: number;
  readonly uScale: number;
  readonly vOffset?: number;
  readonly vScale?: number;
}

/**
 * How an outfit shows, as node names in the pack's model. Wearing an outfit applies exactly
 * this; an outfit with id 'none' describes the dog with nothing on.
 */
export interface OutfitRender {
  /** The clothing itself: shown while worn, with cloth shading and no outline. */
  readonly garments?: readonly string[];
  /** Other nodes shown only while this outfit is worn (a fitted coat under a sweater). */
  readonly show?: readonly string[];
  /** Nodes hidden while this outfit is worn (the full natural coat). */
  readonly hide?: readonly string[];
  readonly palette?: OutfitPalette;
}

export interface OutfitDef {
  readonly id: string;
  /** Key into src/strings (the UI owns wording). */
  readonly labelKey: string;
  /** Calendar months (1-12) when "seasonal" picks this outfit. */
  readonly months?: readonly number[];
  readonly render: OutfitRender;
}

/** 0..1 traits every system reads. No system checks a dog's id to decide behaviour. */
export interface Personality {
  readonly sociability: number; // seeks people and attention
  readonly playfulness: number;
  readonly learnRate: number; // tricks (January)
  readonly focus: number; // resists distraction; low = easily distracted
  readonly foodDrive: number;
  readonly energy: number; // pace and how often routines change
  readonly boldness: number; // approaches vs observes first
  readonly pickiness: number; // above 0.5, pauses for a curious sniff before eating ordinary food
  readonly crowdTolerance: number; // how close another dog may be before stepping away
}

export interface DogPreferences {
  readonly favouriteFood: FoodId;
  readonly ordinaryFood: FoodId;
  readonly favouriteToy: ToyId;
  readonly napSpot: SpotId;
  readonly sunbeamLover: boolean;
}

/** What a dog's sound is for; the pack names the synthetic cue that voices it. `grumble` is short and soft. */
export type DogSound = 'greet' | 'snuffle' | 'bark' | 'happy' | 'grumble';
export type SoundCueId = 'snuffle' | 'bark' | 'squeak' | 'huff';

/**
 * Little things a dog does, opted into by its pack; the brain reads them and never the dog's id,
 * so any dog can take one up. Append-only. Each is gentle by construction:
 * attention-bark: a sociable dog that would love attention and has gone a while without it gives
 *   one soft bark with a gesture of its own, then waits hopefully (never more than once a minute).
 * keep-away: a playful dog holding a toy trots off with it when tapped or called, circles, lets
 *   itself be caught and drops the toy.
 * paw-grumble: stroking its back paws gets one short, soft grumble; it tucks the paw away and is
 *   content again at once. No other region does this.
 * paws-up-greet: the greeting comes right up close, a paws-up lean on the player.
 * lap-rest: when it stays with the player it lies right up against them, as on a lap.
 * begging: a food-loving dog comes and sits looking up brightly whenever the Care menu or the food
 *   picker opens, until it is fed.
 * play-flee: a dog that likes room runs off lightly when another dog bounces at it to play, circles
 *   and comes back: a game, never a fright.
 * touching-nap: a sleepy dog that has just been petted naps pressed up against the player.
 * stranger-bark, come-along: recorded now for walks (January); nothing reads them yet.
 */
export const HABIT_IDS = [
  'attention-bark', 'keep-away', 'paw-grumble', 'paws-up-greet', 'lap-rest', 'begging', 'play-flee',
  'touching-nap', 'stranger-bark', 'come-along',
] as const;
export type HabitId = (typeof HABIT_IDS)[number];
/** Habits kept for a feature that has not arrived yet; the brain ignores them. */
export const LATER_HABIT_IDS = ['stranger-bark', 'come-along'] as const satisfies readonly HabitId[];
export type LaterHabitId = (typeof LATER_HABIT_IDS)[number];

export type Habit =
  | { readonly kind: 'attention-bark'; /** A gesture the pack binds directly, shown with the bark. */ readonly gesture: ActionId }
  | { readonly kind: 'keep-away' }
  | { readonly kind: 'paw-grumble' }
  | { readonly kind: 'paws-up-greet' }
  | { readonly kind: 'lap-rest' }
  | { readonly kind: 'begging' }
  | { readonly kind: 'play-flee' }
  | { readonly kind: 'touching-nap' }
  | { readonly kind: LaterHabitId; /** The feature that will read it. */ readonly arrivesWith: 'walks' };

/** The sounds a habit voices; a pack with the habit maps each in `sounds`. */
export const HABIT_SOUNDS: Readonly<Partial<Record<HabitId, readonly DogSound[]>>> = {
  'attention-bark': ['bark'],
  'paw-grumble': ['grumble'],
};

/**
 * The personality a habit fits. A habit only shows for a dog whose traits lie in these bounds,
 * and the pack contract test fails a pack that declares one it does not fit.
 */
export const HABIT_TRAITS: Readonly<Partial<Record<HabitId, Readonly<Partial<Record<keyof Personality, { readonly min?: number; readonly max?: number }>>>>>> = {
  'attention-bark': { sociability: { min: 0.7 } },
  'keep-away': { playfulness: { min: 0.6 } },
  'lap-rest': { sociability: { min: 0.6 } },
  begging: { foodDrive: { min: 0.7 } },
  'play-flee': { crowdTolerance: { max: 0.5 } },
};

/** True when a personality lies inside a habit's trait bounds (a habit without bounds fits every dog). */
export function fitsHabit(personality: Personality, habit: HabitId): boolean {
  const bounds = HABIT_TRAITS[habit] ?? {};
  return (Object.keys(bounds) as (keyof Personality)[]).every((trait) => {
    const { min = 0, max = 1 } = bounds[trait] ?? {};
    return personality[trait] >= min && personality[trait] <= max;
  });
}

/**
 * The pack's entry for a habit the brain may show now: declared, not kept for later, and a fit for
 * the dog's personality. Undefined otherwise.
 */
export function activeHabit<K extends Exclude<HabitId, LaterHabitId>>(pack: DogPack, kind: K): Extract<Habit, { readonly kind: K }> | undefined {
  const habit = pack.habits?.find((h): h is Extract<Habit, { readonly kind: K }> => h.kind === kind);
  return habit && fitsHabit(pack.personality, kind) ? habit : undefined;
}

/**
 * A dog's identity mark: a flat, transparent 512 px portrait (WebP) for lists in Settings. It is
 * always decorative (gate G6): the dog's name is written beside it wherever it shows, so it has no
 * alt text of its own.
 */
export interface DogMark {
  /** Served path under public/ with its content version: "/dogs/<id>/mark.webp?v=<first 12 of its sha256>". */
  readonly url: string;
}

/**
 * The head as drawn, seen from above with the dog facing straight ahead (metres, from its centre on
 * the floor plane), the most it reaches in any clip it plays standing, sitting or lying, in any mood,
 * looking any way. Left out: a rearing greeting (it lifts the head above the other dogs' heads), and the
 * turn round a dog makes curling up for a nap and back out of it (the whole body turns there).
 */
export interface HeadReach {
  /** How far ahead of the centre the head reaches with it up: standing, walking, trotting, carrying, looking round, resting. */
  readonly reachM: number;
  /** The same with the head down and forward (sim/footprint.ts HEAD_DOWN): sniffing, picking up or setting down a toy, eating, drinking, a play bow. */
  readonly lowReachM: number;
  /** How far to either side of its middle line the head reaches at its widest, ears included. */
  readonly halfWidthM: number;
}

/** G22. The body capsule seen from above, in metres, including the coat, tail and outfit. */
export interface BodyReach {
  /** Distance from the dog's centre to the back of the capsule, including its rounded end. */
  readonly rearM: number;
  /** Distance to either side of the centre line. */
  readonly halfWidthM: number;
}

export interface DogPack {
  readonly id: DogId;
  readonly name: string;
  /** Every asset or change for this dog passes the owner's gate and the red-flag pre-screen. */
  readonly gentle: boolean;
  readonly model: DogModel;
  readonly bones: RigBones;
  readonly morphs: RigMorphs;
  readonly actions: Readonly<Partial<Record<ActionId, ActionBinding>>>;
  readonly moods: Readonly<Record<MoodId, MoodPose>>;
  readonly outfits: readonly OutfitDef[];
  readonly defaultOutfit: OutfitChoice;
  readonly personality: Personality;
  /** How fast each want rises per minute of active play (never while away). */
  readonly wantRates: Readonly<Record<WantId, number>>;
  readonly preferences: DogPreferences;
  readonly sounds: Readonly<Partial<Record<DogSound, SoundCueId>>>;
  /** Ordinary stroll speed in m/s. */
  readonly walkSpeed: number;
  /** Navigation radius in metres. */
  readonly radius: number;
  /** Space for close passing, measured separately from the navigation radius and the head. */
  readonly body: BodyReach;
  /**
   * How far ahead of the dog's centre, on the floor plane in metres, its carry grip sits at the
   * contact moment of its pickup and drop (measured from the model, as
   * scripts/assets/meshy/check-grip.mjs does). The sim stands this far from a toy to pick it up and
   * sets a dropped toy down there. Absent = radius x 1.1. A pack field rather than a shared
   * constant, because shared code holds no per-dog numbers.
   */
  readonly gripReachM?: number;
  /**
   * How far the head as drawn reaches on the floor plane, ears and coat included (measured from the
   * shipped model in every clip; src/dogs/engine.test.ts checks it). Two dogs keep their heads apart
   * with it (sim/footprint.ts headSpace). Absent = derived from the grip reach and the radius.
   */
  readonly head?: HeadReach;
  /**
   * Share of the mood layer's added tail height and wag kept while the dog sits, 0..1. The
   * authored tail in the clips is never scaled; breathing, blinking, ears and head are untouched.
   * Absent = 1 (the standing amounts).
   */
  readonly seatedTailGain?: number;
  /**
   * How this dog meets a bowl. When absent, it stands just outside the bowl's circle
   * (navigation.standOff) and keeps looking at the bowl while it eats.
   */
  readonly meal?: MealFit;
  /** Absent keeps the ordinary drink rate, visit length and amount per sip. */
  readonly drink?: DrinkFit;
  /** Habits this dog shows, each at most once (see HABIT_IDS). None when absent. */
  readonly habits?: readonly Habit[];
  /** Every dog players meet has one (the pack contract checks it); a dev-only test dog may not. */
  readonly mark?: DogMark;
}

/** Follows ACTION_FALLBACKS until the pack binds an action. Always returns a bound action. */
export function resolveAction(pack: DogPack, action: ActionId): ActionId {
  let current: ActionId | undefined = action;
  const seen = new Set<ActionId>();
  while (current && !seen.has(current)) {
    if (pack.actions[current]) return current;
    seen.add(current);
    current = ACTION_FALLBACKS[current];
  }
  return 'idle';
}
