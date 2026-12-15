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
 * unwell, lonely or guilty mood anywhere in the game.
 */
export const MOOD_IDS = [
  'happy', 'excited', 'curious', 'focused', 'content', 'proud', 'playful',
  'sleepy', 'bored', 'puzzled', 'watchful',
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

export type ActionBinding =
  | { readonly kind: 'loop'; readonly clip: ClipRef; readonly metresPerSecond?: number; readonly tags: readonly ContentTag[] }
  | { readonly kind: 'once'; readonly clip: ClipRef; readonly tags: readonly ContentTag[] }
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
  readonly pickiness: number; // snubs ordinary food politely
  readonly crowdTolerance: number; // how close another dog may be before stepping away
}

export interface DogPreferences {
  readonly favouriteFood: FoodId;
  readonly ordinaryFood: FoodId;
  readonly favouriteToy: ToyId;
  readonly napSpot: SpotId;
  readonly sunbeamLover: boolean;
}

export type DogSound = 'greet' | 'snuffle' | 'bark' | 'happy';
export type SoundCueId = 'snuffle' | 'bark' | 'squeak' | 'huff';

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
