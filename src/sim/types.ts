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
  readonly lookAt: Vec2 | 'player' | null;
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

export interface ToyState {
  readonly pos: Vec2;
  readonly heldBy: DogId | null;
  readonly inFlight: { readonly from: Vec2; readonly to: Vec2; readonly startedAt: number; readonly duration: number } | null;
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
}

export type Intent =
  | { readonly kind: 'call'; readonly dog: DogId }
  | { readonly kind: 'tap-dog'; readonly dog: DogId }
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
  | { readonly kind: 'toss-toy'; readonly toy: ToyId; readonly to: Vec2 }
  | { readonly kind: 'tap-floor'; readonly at: Vec2 }
  /** The player opened the Care menu or the food picker (sent each time either opens). */
  | { readonly kind: 'care-open' };

export type SoundCue = 'snuffle' | 'bark' | 'squeak' | 'huff' | 'bowl' | 'water' | 'pat';

export type SimEvent =
  | { readonly kind: 'greet'; readonly dog: DogId }
  | { readonly kind: 'eat'; readonly dog: DogId; readonly food: FoodId }
  | { readonly kind: 'snub'; readonly dog: DogId; readonly food: FoodId }
  | { readonly kind: 'drink'; readonly dog: DogId }
  | { readonly kind: 'petted'; readonly dog: DogId; readonly region: PetRegion }
  | { readonly kind: 'mood'; readonly dog: DogId; readonly mood: MoodId }
  | { readonly kind: 'want'; readonly dog: DogId; readonly want: WantId | null }
  | { readonly kind: 'cue'; readonly dog: DogId | null; readonly cue: SoundCue }
  | { readonly kind: 'pickup' | 'drop'; readonly dog: DogId; readonly toy: ToyId }
  | { readonly kind: 'care'; readonly dog: DogId; readonly what: 'meal' | 'drink' | 'pet' | 'play' }
  /** A dog begins one of its pack's habits (once per moment, for an occasional caption). */
  | { readonly kind: 'habit'; readonly dog: DogId; readonly habit: HabitId };

export interface SimContext {
  readonly packs: ReadonlyMap<DogId, DogPack>;
  readonly layout: HomeLayout;
  /**
   * Gate G1 (`dogs.newMoods`): the shy and mischievous moments as proposed in the portrayal contract (4.1),
   * which wait on the owner's confirmation. Off or absent, nothing makes a dog shy or mischievous:
   * something new reads as curious and teasing play as playful.
   */
  readonly newMoods?: boolean;
  /**
   * Gate G4 (`care.boost`): whether good care also gives the visible "attentive" boost (a dog that
   * reads happier for a while). Absent or true is the recommended option; false is "nothing extra":
   * care still eases wants and is still reported, but `attentive` stays at 0.
   */
  readonly careBoost?: boolean;
}

export interface CreateWorldOptions {
  readonly seed: number;
  readonly roster: readonly DogId[];
}
