/**
 * What the rest of the game sees of the 3D view. Only src/engine and src/scenes import Babylon.
 *
 * Loading rule (guardrail 3): createGameView resolves only when every dog in the roster
 * has loaded. If any dog fails, it rejects and the shell shows a calm "getting things
 * ready" retry. The game never continues with one dog because another failed to load,
 * and never shows a broken, T-posed or partly loaded dog.
 */
import type { ActionId, DogId, DogPack, MoodId, OutfitChoice } from '../dogs/types';
import type { PetRegion, Vec2, World } from '../sim/types';

export type Quality = 'low' | 'balanced' | 'high';

/**
 * How the home is framed (gate G2, switch `home.camera`): wide is the whole room as a fixed
 * diorama; close a fixed camera nearer and lower; follow eases between the two to keep every dog
 * at home in view.
 */
export const CAMERA_MODES = ['wide', 'close', 'follow'] as const;
export type CameraMode = (typeof CAMERA_MODES)[number];

/** A gate switch option as a camera mode; anything else (an older option id) is the wide view. */
export function cameraModeFrom(option: string): CameraMode {
  return (CAMERA_MODES as readonly string[]).includes(option) ? (option as CameraMode) : 'wide';
}

export type PickResult =
  /**
   * A dog: head, chin, back, belly or its back paws. A tap on any of them becomes a tap-dog intent
   * (the dog notices the player); a stroke becomes petting in that region.
   */
  | { readonly kind: 'dog'; readonly dog: DogId; readonly region: PetRegion; readonly at: Vec2 }
  | { readonly kind: 'floor'; readonly at: Vec2 }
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

export interface GameViewOptions {
  readonly quality: Quality;
  readonly reducedMotion: boolean;
  /** 0..1 while models download and prepare. */
  readonly onProgress?: (fraction: number) => void;
  /** The GPU context was lost: drawing has paused; the shell shows its calm retry. */
  readonly onContextLost?: () => void;
  /**
   * The home's framing. Default: the `home.camera` gate's decided or recommended option (no dev
   * override; the shell passes gateValue('home.camera', devMode) to honour one).
   */
  readonly camera?: CameraMode;
  /**
   * Keep each dog's face up where it can be seen (the G8 switch dogs.faceLevel). Default: the switch's
   * decided or recommended option (no dev override; the shell passes gateValue('dogs.faceLevel', devMode)).
   */
  readonly faceLevel?: boolean;
  /** Milliseconds before getting ready counts as failed. Default 30 s. */
  readonly timeoutMs?: number;
  /** Cancels loading (the shell moved on); everything created is disposed. */
  readonly signal?: AbortSignal;
}

export interface GameView {
  /** Draws the world interpolated between the last two sim states (alpha 0..1). */
  render(prev: World, curr: World, alpha: number): void;
  /** Maps a pointer position (CSS px, relative to the viewport) to what is under it. */
  pick(clientX: number, clientY: number): PickResult;
  setQuality(quality: Quality): void;
  setReducedMotion(reduced: boolean): void;
  setOutfit(dog: DogId, choice: OutfitChoice, now: Date): void;
  /** Changes the home's framing; the camera eases over to it. */
  setCamera(mode: CameraMode): void;
  /** Called on resize, fold and rotation. */
  resize(): void;
  stats(): ViewStats;
  /** Developer tools only (Dog lab). Never used by gameplay. */
  readonly debug: {
    play(dog: DogId, action: ActionId): void;
    mood(dog: DogId, mood: MoodId): void;
    /** The dog carries on with its usual behaviour (ends any lab preview). */
    resume(dog: DogId): void;
    /** Each dog at home on screen now (the G2 framing readout and gate captures). */
    framing(): readonly DogFraming[];
  };
  dispose(): void;
}

export type CreateGameView = (
  canvas: HTMLCanvasElement,
  packs: readonly DogPack[],
  options: GameViewOptions,
) => Promise<GameView>;
