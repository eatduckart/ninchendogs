/**
 * What the rest of the game sees of the 3D view. Only src/engine and src/scenes import Babylon.
 *
 * Loading rule (guardrail 3): createGameView resolves only when every dog in the roster
 * has loaded. If any dog fails, it rejects and the shell shows a calm "getting things
 * ready" retry. The game never continues with one dog because another failed to load,
 * and never shows a broken, T-posed or partly loaded dog.
 */
import type { GameFeatures } from '../config/gates';
import type { ActionId, DogId, DogPack, MoodId, OutfitChoice } from '../dogs/types';
import type { HudInsets } from '../game/hudInsets';
import type { ToyId } from '../game/ids';
import type { PieceCopy, Placement } from '../game/items';
import type { HomeLayout } from '../scenes/home/layout';
import type { PetRegion, TossCamera, Vec2, Vec3, World } from '../sim/types';

export type Quality = 'low' | 'balanced' | 'high';

/**
 * What the shell asks of the home camera for a toss (gate G2 'home.tossView').
 * 'follow' uses the usual view. 'widen' eases out to the chosen toss view at the usual calm pace
 * while the player chooses a toy or a toss waits for that view. 'still' brakes calmly and stays
 * where it is. A toss waits for it so it is judged in the view drawn.
 */
export type TossViewAsk = 'follow' | 'widen' | 'still';

export type PickResult =
  /**
   * A dog: head, chin, back, belly or its back paws. A tap on any of them becomes a tap-dog intent
   * (the dog notices the player); a stroke becomes petting in that region.
   */
  | { readonly kind: 'dog'; readonly dog: DogId; readonly region: PetRegion; readonly at: Vec2 }
  | { readonly kind: 'floor'; readonly at: Vec2 }
  /** A toy resting on the floor. A quick tap keeps the floor's usual response. */
  | { readonly kind: 'toy'; readonly toy: ToyId; readonly at: Vec2 }
  /** A tap on a prop invites the dogs over: `at` is where it stands (the sofa's is its seat). */
  | { readonly kind: 'prop'; readonly prop: 'food-bowl' | 'water-bowl' | 'toy-basket' | 'sofa'; readonly at: Vec2 }
  | { readonly kind: 'none' };

export interface ViewStats {
  readonly fps: number;
  readonly frameMs: number;
  readonly drawCalls: number;
  readonly activeMeshes: number;
  readonly triangles: number;
  readonly textureMemoryMB: number;
  readonly renderer: string;
  readonly hardwareScaling: number;
}

/** Where a dog stands on screen right now, in CSS px from the canvas's top left (dev tools only). */
export interface DogFraming {
  readonly dog: DogId;
  /** The pack's standing height at the dog's spot, projected: how tall the dog reads at this framing. */
  readonly heightPx: number;
  /** The posed body's on-screen box (its bounding box, projected). */
  readonly box: { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number };
}

/**
 * What one dog was last drawn doing, read back for motion audits (dev tools only; read-only).
 * Angles are radians; points are world metres (y up).
 */
export interface DogProbe {
  readonly dog: DogId;
  /** The action drawn (after the pack's fallbacks) and its posture phase; a Dog lab preview shows here too. */
  readonly shown: { readonly action: ActionId; readonly phase: 'enter' | 'hold' | 'exit' | null; readonly labPreview: ActionId | null; readonly labMood: MoodId | null };
  /** The clips in the mix, with their weights (they sum to one) and seconds into each. */
  readonly clips: readonly { readonly clip: string; readonly time: number; readonly weight: number; readonly loop: boolean; readonly rate: number }[];
  /** The clip the mix is fading toward. */
  readonly mixTarget: string | null;
  /** Where the root stands (y is the perch height) and its yaw. */
  readonly root: Vec3 & { readonly yaw: number };
  /** The head bone's height in the clip pose, before the gaze turns it. */
  readonly eyeHeight: number | null;
  readonly gaze: {
    /** The point the gaze was given this frame, or null (relaxed). */
    readonly target: Vec3 | null;
    /** The gaze offset applied on top of the clip (neck and head together). */
    readonly yaw: number;
    readonly pitch: number;
    /** The lift the face's floor adds on top of that (faceLevel.ts). */
    readonly lift: number;
    /** World heading from the dog to the target on the floor plane (atan2(dx, dz)), or null. */
    readonly aimHeading: number | null;
    /** Real seconds since the gaze last turned to something new (null: it has not yet). */
    readonly sinceTurn: number | null;
    /** Where the face points now (a unit vector), and the head bone's position. */
    readonly face: Vec3;
    readonly headAt: Vec3;
  };
  /** Influence of every eye, lid, blink and breath shape the model has, by name. */
  readonly morphs: Readonly<Record<string, number>>;
  /** 0..1 through a procedural blink, or null between blinks. */
  readonly blink: number | null;
  /**
   * How long the eyes have been open since the last blink, and the longest they ever stay open at the
   * blink rate drawn (seconds, vitals openMaxSeconds); whether the head is unsettled, so a blink that
   * falls due waits (dogActor headUnsettled).
   */
  readonly eyesOpen: { readonly seconds: number; readonly most: number; readonly unsettled: boolean };
  /** The mood layer's lid closure (0 open) and the other mood channels as drawn. */
  readonly mood: Readonly<Record<string, number>>;
  /** Any bone named for an eye, with its local rotation (a quaternion). */
  readonly eyeBones: readonly { readonly name: string; readonly rotation: { readonly x: number; readonly y: number; readonly z: number; readonly w: number } }[];
  /** Where a carried toy sits (the carry socket's grip), when the rig has one. */
  readonly grip: Vec3 | null;
}

/** The whole view as last drawn (dev tools only). */
export interface ViewProbe {
  /** The interpolated sim seconds of the last frame drawn, or null before the first. */
  readonly simTime: number | null;
  readonly dogs: readonly DogProbe[];
  /** Each toy in the room where it was last drawn. */
  readonly toys: Readonly<Partial<Record<ToyId, Vec3>>>;
}

export interface GameViewOptions {
  /** The floor plan used by the simulation for this visit. Defaults to the authored room. */
  readonly layout?: HomeLayout;
  readonly features?: GameFeatures;
  /** Local time for the room's visual lighting only; null keeps the usual daytime light. */
  readonly lightingTime?: () => Date | null;
  /** Is this loose toy in the player's hand while aiming or waiting to throw? Absent means no. */
  readonly toyInHand?: (toy: ToyId) => boolean;
  /**
   * When true, a 'widen' request and tossViewReady refer to the nearer toss view.
   * Omitted or false keeps the whole-floor view.
   */
  readonly nearerToss?: boolean;
  readonly quality: Quality;
  readonly reducedMotion: boolean;
  /** 0..1 while models download and prepare. */
  readonly onProgress?: (fraction: number) => void;
  /** The GPU context was lost: drawing has paused; the shell shows its calm retry. */
  readonly onContextLost?: () => void;
  /** Milliseconds before getting ready counts as failed. Default 30 s. */
  readonly timeoutMs?: number;
  /** Cancels loading (the shell moved on); everything created is disposed. */
  readonly signal?: AbortSignal;
}

/** The current stroke on the close-up subject. The Pet key has no hand position. */
export interface CloseUpStroke {
  /** Speed in CSS pixels per second, supplied by the shell. */
  readonly strokeSpeed: number;
  readonly source: 'pointer' | 'key';
}

/** G15. What the floor shows while the room is arranged. Every place is already checked. */
export interface ArrangeMarks {
  /** Places offered to the piece in hand. */
  readonly places: readonly Placement[];
  /** The one the step buttons are on. */
  readonly marked: Placement | null;
  /** The piece in hand, outlined where the floor plan has it. Null while it is in storage. */
  readonly held: PieceCopy | null;
}

export interface GameView {
  /**
   * Interpolates the world (alpha 0..1). Omit the close-up stroke or pass null when there is no contact.
   * roomLifts gives the duration of the uninterrupted slow stroke up to each confirmed hand
   * lift, in active milliseconds. It applies to this draw only.
   * Ignore roomLifts when closeUp names a subject. Omitted, null and empty all mean no lifts.
   * Only finite, positive durations for ids in curr.dogs count.
   */
  render(
    prev: World, curr: World, alpha: number, closeUp?: DogId | null, stroke?: CloseUpStroke | null,
    roomLifts?: ReadonlyMap<DogId, number> | null,
  ): void;
  /** Maps a pointer position (CSS px, relative to the viewport) to what is under it. */
  pick(clientX: number, clientY: number): PickResult;
  setQuality(quality: Quality): void;
  setReducedMotion(reduced: boolean): void;
  setOutfit(dog: DogId, choice: OutfitChoice, now: Date): void;
  /** How the player sees the room now: sent with a toss, so it is judged in this very view (sim TossCamera). */
  tossCamera(): TossCamera;
  /**
   * What the camera does for a toss (gate G2 'home.tossView'), from the next frame drawn: see
   * TossViewAsk. A toy waiting to go or in the air holds it where it is, whatever is asked.
   */
  askTossView(ask: TossViewAsk): void;
  /**
   * Whether the last frame drawn stands still as last asked, in the chosen toss view for 'widen'
   * or anywhere for 'still' and 'follow'. A toss is judged in the view drawn while it flies.
   */
  tossViewReady(): boolean;
  /**
   * G20. Whether the last frame drawn was the room's own view: the camera close to a dog has gone all the way back, or
   * there was none. The room's camera may still be moving with the dogs, which a throw by hand does not wait for
   * (tossViewReady asks for rest as well).
   */
  closeViewDone?(): boolean;
  /** Space occupied by the overlay at each edge of the stage, in CSS pixels. */
  setHudInsets?(insets: HudInsets): void;
  /**
   * G15. Draws the next frame in this floor plan: furniture, picking, camera and the heights dogs rest at.
   * The dogs, toys and bowls carry on. Give the simulation the same plan before that frame.
   */
  setLayout?(layout: HomeLayout): void;
  /** Null clears the floor. */
  markPlaces?(marks: ArrangeMarks | null): void;
  /** The movable piece under a pointer (CSS px, relative to the viewport), and the floor there. */
  pickPiece?(clientX: number, clientY: number): { readonly piece: PieceCopy | null; readonly at: Vec2 | null };
  /** Called on resize, fold and rotation. */
  resize(): void;
  stats(): ViewStats;
  /** Developer tools only (Dog lab). Never used by gameplay. */
  readonly debug: {
    play(dog: DogId, action: ActionId): void;
    mood(dog: DogId, mood: MoodId): void;
    /** The dog carries on with its usual behaviour (ends any lab preview). */
    resume(dog: DogId): void;
    /** Each dog at home on screen now (the dev framing line and gate captures). */
    framing(): readonly DogFraming[];
    /** What every dog and toy was last drawn doing (motion audits). Reads only; changes nothing. */
    probe(): ViewProbe;
  };
  dispose(): void;
}

export type CreateGameView = (
  canvas: HTMLCanvasElement,
  packs: readonly DogPack[],
  options: GameViewOptions,
) => Promise<GameView>;
