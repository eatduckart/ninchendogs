/**
 * The contract between the game shell (src/main.ts) and the Preact UI (src/ui).
 * The UI renders a HudModel and calls GameActions; it never touches the sim or engine.
 */
import type { DogId, MoodId, OutfitChoice, OutfitDef } from '../dogs/types';
import type { FoodId, ToyId, WantId } from '../game/ids';

export type Phase = 'booting' | 'loading' | 'ready' | 'retry';

/**
 * A dog at home, as the UI sees it. The home screen shows nothing about the dogs (gate G3): they
 * show how they are and what they would like in the world. The UI uses this for the focus-only
 * Pet and Call controls (whose screen-reader description reads the mood and want), the Toy choice
 * and the Wardrobe section in Settings.
 */
export interface DogChip {
  readonly id: DogId;
  readonly name: string;
  /** The served URL of the dog's identity mark (its pack's mark), or null while it has none. */
  readonly mark: string | null;
  /** Read only by screen readers, in the Pet button's description; never shown on screen. */
  readonly mood: MoodId;
  /** The single most noticeable want right now, or null when content (screen readers only, like mood). */
  readonly want: WantId | null;
  /** 0..1 care boost ("ready to play"). */
  readonly attentive: number;
  readonly outfit: OutfitChoice;
  readonly outfits: readonly OutfitDef[];
  /**
   * The toy in this dog's mouth right now (carried, or in a game of its own), or null. The Toy
   * choice shows that toy as with this dog instead of offering to toss it. Absent reads as null.
   */
  readonly holding?: ToyId | null;
}

/** A dog the game knows, home today or not. */
export interface RosterDog {
  readonly id: DogId;
  readonly name: string;
  /** As DogChip.mark. */
  readonly mark: string | null;
}

export interface HudModel {
  readonly phase: Phase;
  /** 0..1 while loading. */
  readonly progress: number;
  readonly dogs: readonly DogChip[];
  /** Every dog the game knows, for the "who's home today" setting. */
  readonly roster: readonly RosterDog[];
  /** A short, gentle line for the live region and an unobtrusive caption; null when quiet. */
  readonly caption: string | null;
}

export interface GameActions {
  serveFood(food?: FoodId): void;
  serveWater(): void;
  tossToy(toy?: ToyId): void;
  call(dog: DogId): void;
  /** One slow stroke along the dog's back: petting without touch (keyboard, switch access). */
  pet(dog: DogId): void;
  setOutfit(dog: DogId, choice: OutfitChoice): void;
  /** 'all' or a non-empty subset; applies on the next load without explanation. */
  setWhoIsHome(choice: 'all' | readonly DogId[]): void;
  /**
   * The player opened the Care drawer or its food picker; called each time either opens. The
   * shell sends the sim's 'care-open' intent, so a dog with the begging habit comes over hopefully.
   */
  careOpened(): void;
  exportSave(): Promise<Blob>;
  importSave(file: File): Promise<void>;
  retryLoad(): void;
}
