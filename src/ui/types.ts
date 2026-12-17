/**
 * The contract between the game shell (src/main.ts) and the Preact UI (src/ui).
 * The UI renders a HudModel and calls GameActions; it never touches the sim or engine.
 */
import type { DogId, MoodId, OutfitChoice, OutfitDef } from '../dogs/types';
import type { FoodId, ToyId, WantId } from '../game/ids';

export type Phase = 'booting' | 'loading' | 'ready' | 'retry';

/**
 * A dog at home, as the UI sees it. The home screen itself shows none of this (gate G3): the
 * dogs show what they would like, and a tap on a dog opens its card, which reads it.
 */
export interface DogChip {
  readonly id: DogId;
  readonly name: string;
  /** The served URL of the dog's identity mark (its pack's mark), or null while it has none. */
  readonly mark: string | null;
  readonly mood: MoodId;
  /** The single most noticeable want right now, or null when content. */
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
  /**
   * Calls `onTap` each time the player taps the scene: with the dog's id for a tap on a dog (the
   * 'tap-dog' intent), so the UI can open that dog's card, and with null for a tap anywhere else (the
   * floor or a prop, the 'tap-floor' intent, or the wall and window, which send no intent), so an
   * open card can step aside. Strokes are not taps. `onTap` returns true when the tap only put
   * something away (an open card): such a floor tap does not reach the dogs, as it was not the
   * player pointing somewhere. A tap on a dog always reaches the sim. Returns a function that stops
   * watching.
   */
  watchSceneTaps(onTap: (dog: DogId | null) => boolean | void): () => void;
  exportSave(): Promise<Blob>;
  importSave(file: File): Promise<void>;
  retryLoad(): void;
}
