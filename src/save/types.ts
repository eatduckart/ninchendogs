/**
 * Player progress. Device-first; synced to Firestore after sign-in (later PR).
 *
 * No second loss (guardrail 8): two saves are always combined with mergeSaves(), an
 * additive join. Counters take the larger value, sets take the union, preferences take
 * the most recently chosen value. Nothing a player earned can ever go down.
 * Wants and moods are session-only and are never saved: time away changes nothing.
 */
import type { DogId, OutfitChoice } from '../dogs/types';
import type { FoodId } from '../game/ids';

export const SAVE_SCHEMA = 1 as const;

export interface DogProgress {
  /** Grows with every kind interaction; never decreases. */
  readonly bond: number;
  readonly meals: number;
  readonly drinks: number;
  readonly pets: number;
  readonly plays: number;
  readonly outfit: OutfitChoice;
  /** ms epoch when the outfit was last chosen (0 = never chosen; the pack default applies). */
  readonly outfitChosenAt: number;
}

export interface SaveV1 {
  readonly schema: typeof SAVE_SCHEMA;
  /** Strictly increasing on every write from any device (max of both + 1 on merge-write). */
  readonly rev: number;
  /** ms epoch of the last write; informational only, never used to discard data. */
  readonly updatedAt: number;
  readonly createdAt: number;
  /** Random id of the device that last wrote. */
  readonly device: string;
  /** Build sha that last wrote. */
  readonly build: string;
  /** Reserved for a later shared-household mode (D10). */
  readonly householdId: string | null;
  readonly dogs: Readonly<Record<DogId, DogProgress>>;
  /** Special pantry items only; everyday basics never run out and are not counted. */
  readonly pantry: Readonly<Partial<Record<FoodId, number>>>;
  /** First-run hints and milestones already shown (set; union on merge). */
  readonly seen: readonly string[];
}

/** Where a save lives. Preview deploys never touch the real slot. */
export type SaveSlot = 'main' | 'preview' | 'sandbox';

/** Device records use separate guest generations and player records in each site’s own slot. */
export type SaveKey = SaveSlot | `${Exclude<SaveSlot, 'sandbox'>}:${'player' | 'guest'}:${string}`;
