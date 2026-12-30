/**
 * The save algebra. mergeSaves is the one way two copies of a save combine: two tabs, an
 * imported copy, and later the cloud. It is a join (commutative, associative, idempotent), so
 * the result never depends on order and merging again changes nothing. Every field only moves
 * up: counters take the larger value, sets the union, and choices the most recently made one.
 */
import type { DogId } from '../dogs/types';
import { FOOD_IDS, type FoodId } from '../game/ids';
import { bump, canonicalJson, clock, dogEntry, labelOr, parseSave, stableJson } from './schema';
import { SAVE_SCHEMA, WALLET_SCHEMA, type DogProgress, type OwnedItem, type PlacementRecord, type Save, type SaveV1 } from './types';
import { wireSave, withWallet } from './wallet';

export function mergeSaves(a: Save, b: Save): Save {
  const writer = compareWriter(a, b) >= 0 ? a : b;
  const base: SaveV1 = {
    schema: SAVE_SCHEMA,
    rev: Math.max(a.rev, b.rev),
    updatedAt: Math.max(a.updatedAt, b.updatedAt),
    createdAt: Math.min(a.createdAt, b.createdAt),
    device: writer.device,
    build: writer.build,
    householdId: mergeHousehold(a.householdId, b.householdId),
    dogs: mergeDogs(a.dogs, b.dogs),
    pantry: mergePantry(a.pantry, b.pantry),
    seen: [...new Set([...a.seen, ...b.seen])].sort(),
  };
  if (a.schema === SAVE_SCHEMA && b.schema === SAVE_SCHEMA) return base;
  const x = withWallet(a);
  const y = withWallet(b);
  return {
    ...base, schema: WALLET_SCHEMA, earned: Math.max(x.earned, y.earned),
    owned: mergeOwned(x.owned, y.owned), placement: choosePlacement(x.placement, y.placement),
  };
}

type Owned = Readonly<Record<string, OwnedItem>>;

function mergeOwned(a: Owned, b: Owned): Owned {
  const result: Record<string, OwnedItem> = {};
  for (const id of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()) {
    const x = Object.hasOwn(a, id) ? a[id] : undefined;
    const y = Object.hasOwn(b, id) ? b[id] : undefined;
    result[id] = { count: Math.max(x?.count ?? 0, y?.count ?? 0), paid: Math.max(x?.paid ?? 0, y?.paid ?? 0) };
  }
  return result;
}

/** Two valid layouts can overlap if spliced together. Choose the whole list, even for a tie. */
function choosePlacement(a: PlacementRecord | null, b: PlacementRecord | null): PlacementRecord | null {
  if (!a || !b) return a ?? b;
  if (a.chosenAt !== b.chosenAt) return a.chosenAt > b.chosenAt ? a : b;
  return stableJson(a.placed) >= stableJson(b.placed) ? a : b;
}

/**
 * Applies a change and joins the result with the save it started from, so a change can add
 * but never take anything away. Null when the change throws or does not produce a valid save.
 */
export function joinChange(save: Save, change: (s: Save) => Save): Save | null {
  try {
    const changed = change(save);
    if (changed === save) return save;
    const valid = parseSave(changed);
    // Even two valid saves can contain more distinct ids together than either has room for.
    return valid ? parseSave(mergeSaves(save, valid)) : null;
  } catch {
    return null;
  }
}

/**
 * True when two saves hold the same progress: the same dogs, pantry, seen, wallet, placement, createdAt and
 * householdId. rev, updatedAt, device and build are bookkeeping and are ignored. Sync compares
 * with this, so two devices never bounce rev bumps back and forth.
 */
export function sameProgress(a: Save, b: Save): boolean {
  return canonicalJson(progressOf(a)) === canonicalJson(progressOf(b));
}

/** The save with its bookkeeping set to fixed values, so only progress is left to compare. */
const progressOf = (save: Save): Save => ({ ...wireSave(save), rev: 0, updatedAt: 0, device: '', build: '' });

/** Every write stamps the joined save: one revision higher, by this device and build, never earlier than before. */
export function stampSave(save: Save, writer: { readonly device: string; readonly build: string }, now: number): Save {
  return {
    ...save,
    rev: bump(save.rev),
    updatedAt: Math.max(save.updatedAt, clock(now)),
    device: labelOr(writer.device),
    build: labelOr(writer.build),
  };
}

const compareText = (x: string, y: string): number => (x < y ? -1 : x > y ? 1 : 0);

/** Orders saves by (rev, device, build), so a tie still picks the same writer on every device. */
function compareWriter(a: Save, b: Save): number {
  return a.rev - b.rev || compareText(a.device, b.device) || compareText(a.build, b.build);
}

/** A household id is never dropped; two different ids keep the lexically larger, so every device agrees. */
function mergeHousehold(a: string | null, b: string | null): string | null {
  if (a === null) return b;
  if (b === null) return a;
  return a > b ? a : b;
}

function mergeDogs(a: Readonly<Record<DogId, DogProgress>>, b: Readonly<Record<DogId, DogProgress>>): Record<DogId, DogProgress> {
  const dogs: Record<DogId, DogProgress> = {};
  for (const id of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()) {
    const x = dogEntry(a, id);
    const y = dogEntry(b, id);
    const entry = x && y ? mergeDog(x, y) : (x ?? y);
    if (entry) dogs[id] = entry;
  }
  return dogs;
}

function mergeDog(x: DogProgress, y: DogProgress): DogProgress {
  // The later choice wins; an exact tie on the stamp falls back to the outfit id, so the order of merging never matters.
  const chosen = x.outfitChosenAt - y.outfitChosenAt || compareText(x.outfit, y.outfit);
  const outfitFrom = chosen >= 0 ? x : y;
  return {
    bond: Math.max(x.bond, y.bond),
    meals: Math.max(x.meals, y.meals),
    drinks: Math.max(x.drinks, y.drinks),
    pets: Math.max(x.pets, y.pets),
    plays: Math.max(x.plays, y.plays),
    outfit: outfitFrom.outfit,
    outfitChosenAt: outfitFrom.outfitChosenAt,
  };
}

function mergePantry(a: Readonly<Partial<Record<FoodId, number>>>, b: Readonly<Partial<Record<FoodId, number>>>): Partial<Record<FoodId, number>> {
  const pantry: Partial<Record<FoodId, number>> = {};
  for (const food of FOOD_IDS) {
    const x = a[food];
    const y = b[food];
    if (x !== undefined || y !== undefined) pantry[food] = Math.max(x ?? 0, y ?? 0);
  }
  return pantry;
}
