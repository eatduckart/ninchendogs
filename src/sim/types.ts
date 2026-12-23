/**
 * The pure, deterministic simulation contract. src/sim never imports Babylon or the DOM.
 * The engine renders a World; the UI reads moods and wants from it; input becomes Intents.
 *
 * Coordinates: metres, floor at y = 0, x to the right, z toward the camera.
 * Heading: forward = (sin h, cos h) in (x, z); h = 0 faces the camera (the player).
 *
 * Implementations (owned by the sim module):
 *   createWorld(ctx, { seed, roster }): World
 *   stepWorld(world, intents, ctx): World      // advances exactly SIM_DT
 */
import type { GameFeatures } from '../config/gates';
import type { ActionId, DogId, DogPack, HabitId, MoodId } from '../dogs/types';
import type { FoodId, ToyId, WantId } from '../game/ids';
import type { HomeLayout } from '../scenes/home/layout';

export const SIM_HZ = 60;
export const SIM_DT = 1 / SIM_HZ;

/** Wants never rise above this: the mildest "ready for…" (guardrail 2). */
export const WANT_CAP = 0.7;

export interface Vec2 {
  readonly x: number;
  readonly z: number;
}

/**
 * Where a dog looks: the player (the camera), a point on the floor, or a toy wherever it is (in the
 * air, the engine follows it along the arc it draws; tossArc.ts).
 */
export type LookTarget = Vec2 | 'player' | { readonly toy: ToyId };

export type Posture = 'stand' | 'sit' | 'lie' | 'nap' | 'belly_up';
/** Where a stroke lands. `paws` is the back paws. */
export type PetRegion = 'head' | 'chin' | 'back' | 'belly' | 'paws';

export interface DogState {
  readonly id: DogId;
  readonly pos: Vec2;
  readonly heading: number;
  /** Travel speed in m/s, used for gait choice and clip playback rate. */
  readonly speed: number;
  /** The logical action the view shows now (already resolved for this dog's pack). */
  readonly action: ActionId;
  /** Sim seconds when `action` began; views seek one-shots and posture phases from it. */
  readonly actionStartedAt: number;
  /** For posture actions: which part is showing. */
  readonly posturePhase: 'enter' | 'hold' | 'exit' | null;
  readonly posture: Posture;
  readonly mood: MoodId;
  /** 0 = content … WANT_CAP = the mildest "ready for". Rises only during active play. */
  readonly wants: Readonly<Record<WantId, number>>;
  /** 0..1 "ready to play" boost from recent care. Eases back toward 0; never negative. */
  readonly attentive: number;
  readonly lookAt: LookTarget | null;
  readonly holding: ToyId | null;
  readonly petting: { readonly region: PetRegion; readonly since: number } | null;
  /** Per-dog random stream state (mulberry32), JSON-safe. */
  readonly rng: number;
  /**
   * The brain's own memory (what the dog is busy with and why): opaque, JSON-safe and owned by
   * src/sim. Engine, UI and tools never read it; code that patches a DogState keeps it as is.
   */
  readonly mind?: unknown;
}

export interface BowlState {
  readonly food: FoodId | null;
  /** 0..1 */
  readonly foodLeft: number;
  /** 0..1 */
  readonly water: number;
}

interface TossTarget {
  readonly to: Vec2;
  /** G24. Keep the drag's aimed floor point through every wait. The Toy button omits it. */
  readonly aim?: Vec2;
  readonly camera: TossCamera | null;
}

export interface ToyState {
  readonly pos: Vec2;
  readonly heldBy: DogId | null;
  readonly inFlight: ToyFlight | null;
  /**
   * A toss to start once the flight under way ends: a toy lying in view beside a dog first rolls back
   * along the floor to the player's hand, then is tossed from there (tossPath.ts). Absent reads as none.
   */
  readonly then?: ToyFlight | null;
  /**
   * A tossed toy is kept in the player's sight from the toss until `until` (a little after it lands):
   * every dog but the one fetching it keeps out of the floor between it and the camera at `eye`
   * (tossPath.ts sightBodies). Absent reads as none.
   */
  readonly sight?: { readonly eye: Vec3; readonly until: number } | null;
  /**
   * A toss the player asked for that waits its turn, judged in the player's view as it was then: the toy
   * was still on its way somewhere (in the air, rolling back to the hand, being nosed aside), and goes as
   * it comes to rest; or no way was clear just then (dogs right round it), and it is tried again at
   * `tryAt` and after, until `until` (then the 'no-room' event says so). Absent reads as none.
   */
  readonly asked?: (TossTarget & {
    readonly tryAt: number;
    readonly until: number | null;
    /** Later requests in order, each with its own view and a fresh wait when its turn comes. Omitted when empty. */
    readonly more?: readonly TossTarget[];
  }) | null;
}

export interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/**
 * How the player sees the room at the moment of a toss (the home camera, scenes/home/camera.ts): the
 * screen's shape (width over height), where the camera stands between its near (0) and far (1)
 * framings, how far it has slid sideways and risen (metres; an absent `lift` reads as 0), and, while
 * it is still moving, the framing where it comes to rest (`goal`). The camera holds while a tossed toy
 * waits to go or is in the air (a toss normally goes once it stands still, so the view at the toss is
 * the one drawn throughout; should it be moving, it comes to rest calmly at `goal`). A toss leaves the
 * player's hand just below this view and lands in plain view in it.
 */
export interface TossCamera {
  readonly aspect: number;
  readonly zoom: number;
  readonly pan: number;
  readonly lift?: number;
  /** Where the camera comes to rest, when it is still moving; null when it stands still. */
  readonly goal: { readonly zoom: number; readonly pan: number; readonly lift?: number } | null;
}

/**
 * A toy in the air (tossArc.ts): it leaves `from` at `height` metres above where it will rest and
 * lands on `to`, rising by up to `arc` metres more on the way (most halfway), over `duration` seconds.
 */
export interface ToyFlight {
  readonly from: Vec2;
  readonly to: Vec2;
  readonly startedAt: number;
  readonly duration: number;
  readonly height: number;
  readonly arc: number;
  /**
   * How the toy moves on its way: 'toss' (absent reads as this) turns over once high in the air; along
   * the floor (nosed aside, rolled back to the hand, rolled in) a round toy 'roll's and a long one
   * 'slide's, never tumbling end over end.
   */
  readonly motion?: 'toss' | 'roll' | 'slide';
}

export interface World {
  /** Sim seconds since this session started. */
  readonly t: number;
  readonly tick: number;
  readonly dogs: Readonly<Record<DogId, DogState>>;
  /** Who is home this session, in roster order. */
  readonly order: readonly DogId[];
  readonly bowls: BowlState;
  readonly toys: Readonly<Partial<Record<ToyId, ToyState>>>;
  /** Events emitted by the most recent step only (UI, audio and saves consume them). */
  readonly events: readonly SimEvent[];
  /** Player actions that reached a care moment this step, once per action. Absent means zero. */
  readonly playerCare?: number;
  /** G14. The corresponding care events in order, for this step only. Absent before the first step or when disabled. */
  readonly playerCareKinds?: readonly Extract<SimEvent, { kind: 'care' }>[];
}

export type Intent =
  | { readonly kind: 'call'; readonly dog: DogId }
  | { readonly kind: 'tap-dog'; readonly dog: DogId }
  /** A close-up begins. The usual pet intents carry the hand's movements. */
  | { readonly kind: 'attend'; readonly dog: DogId }
  | {
      readonly kind: 'pet';
      readonly dog: DogId;
      readonly region: PetRegion;
      readonly phase: 'start' | 'move' | 'end';
      /** Screen-space stroke speed in CSS px/s (slow strokes feel best). */
      readonly strokeSpeed: number;
    }
  | { readonly kind: 'serve-food'; readonly food: FoodId }
  | { readonly kind: 'serve-water' }
  | {
      readonly kind: 'toss-toy';
      readonly toy: ToyId;
      /** The usual button target. */
      readonly to: Vec2;
      /** Aimed floor point in metres, set at release. A flick may aim farther along the drag. The same clear-path checks apply. */
      readonly aim?: Vec2;
      /** The player's view at the toss (absent: a portrait phone's follow framing on the dogs). */
      readonly camera?: TossCamera;
    }
  | { readonly kind: 'tap-floor'; readonly at: Vec2 }
  /** The player opened the Care menu or the food picker (sent each time either opens). */
  | { readonly kind: 'care-open' };

export type SoundCue = 'snuffle' | 'bark' | 'squeak' | 'huff' | 'bowl' | 'water' | 'pat';

export type SimEvent =
  | { readonly kind: 'greet'; readonly dog: DogId }
  | { readonly kind: 'eat'; readonly dog: DogId; readonly food: FoodId }
  | { readonly kind: 'drink'; readonly dog: DogId }
  /** The guide acknowledges a refill. A drink is still a separate moment of care. */
  | { readonly kind: 'water-served' }
  | { readonly kind: 'petted'; readonly dog: DogId; readonly region: PetRegion }
  | { readonly kind: 'mood'; readonly dog: DogId; readonly mood: MoodId }
  | { readonly kind: 'want'; readonly dog: DogId; readonly want: WantId | null }
  | { readonly kind: 'cue'; readonly dog: DogId | null; readonly cue: SoundCue }
  | { readonly kind: 'pickup' | 'drop'; readonly dog: DogId; readonly toy: ToyId }
  | { readonly kind: 'care'; readonly dog: DogId; readonly what: 'meal' | 'drink' | 'pet' | 'play' }
  /** A dog begins one of its pack's habits (once per moment, for an occasional caption). */
  | { readonly kind: 'habit'; readonly dog: DogId; readonly habit: HabitId }
  /** A toss the player asked for found no clear way at all just now (the dogs fill the room): said, never silently dropped. */
  | { readonly kind: 'no-room'; readonly toy: ToyId };

export interface SimContext {
  readonly packs: ReadonlyMap<DogId, DogPack>;
  readonly layout: HomeLayout;
  readonly features?: GameFeatures & {
    /** G24. Fetch practice from the start of this visit, 0 to 1 for each dog. */
    readonly practice?: Readonly<Partial<Record<DogId, number>>>;
  };
  /**
   * Gate G1 (`dogs.newMoods`): the shy and mischievous moments as proposed in the portrayal contract (4.1),
   * which wait on the owner's confirmation. Off or absent, nothing makes a dog shy or mischievous:
   * something new reads as curious and teasing play as playful.
   */
  readonly newMoods?: boolean;
}

export interface CreateWorldOptions {
  readonly seed: number;
  readonly roster: readonly DogId[];
}
