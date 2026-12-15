/**
 * The contract between the game shell (src/main.ts) and the Preact UI (src/ui).
 * The UI renders a HudModel and calls GameActions; it never touches the sim or engine.
 */
import type { DogId, MoodId, OutfitChoice, OutfitDef } from '../dogs/types';
import type { FoodId, ToyId, WantId } from '../game/ids';

export type Phase = 'booting' | 'loading' | 'ready' | 'retry';

export interface DogChip {
  readonly id: DogId;
  readonly name: string;
  readonly mood: MoodId;
  /** The single most noticeable want right now, or null when content. */
  readonly want: WantId | null;
  /** 0..1 care boost ("ready to play"). */
  readonly attentive: number;
  readonly outfit: OutfitChoice;
  readonly outfits: readonly OutfitDef[];
}

export interface HudModel {
  readonly phase: Phase;
  /** 0..1 while loading. */
  readonly progress: number;
  readonly dogs: readonly DogChip[];
  /** Every dog the game knows, for the "who's home today" setting. */
  readonly roster: readonly { readonly id: DogId; readonly name: string }[];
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
  exportSave(): Promise<Blob>;
  importSave(file: File): Promise<void>;
  retryLoad(): void;
}
