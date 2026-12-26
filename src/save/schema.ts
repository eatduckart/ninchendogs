/**
 * What a save is: the strict parser, the empty save and canonical equality.
 *
 * parseSave is all-or-nothing, as the Firestore rules will be: one bad field rejects the whole
 * document, so nothing half-valid is ever joined into a player's progress. It never throws.
 * Bounds may only ever widen: a save that parsed once must parse in every later build.
 *
 * Dogs are keyed by pack id and created on first care, so adding a dog needs no change here,
 * and a save that knows a dog this build does not is still read and kept whole.
 */
import type { DogId, OutfitChoice } from '../dogs/types';
import { FOOD_IDS, isFoodId, isSpotId, type FoodId } from '../game/ids';
import { isArrangement, isItemId, ITEM_IDS, MAX_OWNED, MAX_PLACED } from '../game/items';
import { SAVE_SCHEMA, WALLET_SCHEMA, type DogProgress, type SaveV1 } from './types';

/** Far above anything the game writes; they only stop a damaged or hand-made file from growing without end. */
export const MAX_DOGS = 64;
export const MAX_SEEN = 1024;
const MAX_ITEM_IDS = 128;
/** Longest device id, build sha or household id; the Firestore rules test reads it from here. */
export const LABEL_MAX = 64;

// Ids start with a letter or digit, so '__proto__' can never become a key.
const RECORD_KEY = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const OUTFIT = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;
const SEEN_ID = /^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,95}$/;
const LABEL = new RegExp(`^[A-Za-z0-9._:-]{1,${LABEL_MAX}}$`);

/** Every pack id must satisfy this for its progress to be saved (the dogs contract test checks it). */
export const isDogKey = (v: unknown): v is DogId => typeof v === 'string' && RECORD_KEY.test(v);
export const isOutfitChoice = (v: unknown): v is OutfitChoice => typeof v === 'string' && OUTFIT.test(v);
/** Hint and milestone ids kept in `seen`. */
export const isSeenId = (v: unknown): v is string => typeof v === 'string' && SEEN_ID.test(v);
/** Device ids, build shas and household ids. */
export const isLabel = (v: unknown): v is string => typeof v === 'string' && LABEL.test(v);
/** Counters and ms timestamps: whole, non-negative and exactly representable. */
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;

/** Plain objects only (JSON, IndexedDB and Firestore all produce them); arrays, dates and class instances are not saves. */
export function isPlainRecord(v: unknown): v is Record<string, unknown> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false;
  const proto: unknown = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

export function hasExactKeys(v: Record<string, unknown>, keys: readonly string[]): boolean {
  const own = Object.keys(v);
  return own.length === keys.length && keys.every((k) => Object.hasOwn(v, k));
}

/** A clock reading as a save timestamp: a device clock that jumps or breaks must still produce a valid save. */
export function clock(now: number): number {
  return Number.isFinite(now) ? Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, Math.floor(now))) : 0;
}

/** One step up, saturating, so a counter can never overflow into an invalid save. */
export const bump = (n: number): number => Math.min(Number.MAX_SAFE_INTEGER, n + 1);

const MAX_DATE_MS = 8.64e15;
export const isoTime = (ms: number): string => new Date(Math.min(clock(ms), MAX_DATE_MS)).toISOString();

/** Informational labels fall back rather than making a save unwritable. */
export const labelOr = (v: string): string => (isLabel(v) ? v : 'unknown');

/** A dog's entry before its first care. `outfit` is a placeholder until outfitChosenAt is set. */
export const EMPTY_DOG_PROGRESS: DogProgress = {
  bond: 0, meals: 0, drinks: 0, pets: 0, plays: 0, outfit: 'seasonal', outfitChosenAt: 0,
};

/** A dog's own entry. Plain property access would also find inherited names such as "constructor". */
export function dogEntry(dogs: Readonly<Record<DogId, DogProgress>>, dog: DogId): DogProgress | undefined {
  return Object.hasOwn(dogs, dog) ? dogs[dog] : undefined;
}

export function hasProgress(save: SaveV1): boolean {
  return save.householdId !== null || Object.keys(save.dogs).length > 0 || Object.keys(save.pantry).length > 0 || save.seen.length > 0;
}

export function emptySave(device: string, build: string, now: number): SaveV1 {
  const at = clock(now);
  return {
    schema: SAVE_SCHEMA,
    rev: 0,
    updatedAt: at,
    createdAt: at,
    device: labelOr(device),
    build: labelOr(build),
    householdId: null,
    dogs: {},
    pantry: {},
    seen: [],
  };
}

const SAVE_KEYS = ['schema', 'rev', 'updatedAt', 'createdAt', 'device', 'build', 'householdId', 'dogs', 'pantry', 'seen'] as const;
const WALLET_KEYS = [...SAVE_KEYS, 'earned', 'owned', 'placement'];
const DOG_KEYS = ['bond', 'meals', 'drinks', 'pets', 'plays', 'outfit', 'outfitChosenAt'] as const;

/** The save in canonical form (dogs and seen sorted, pantry in FOOD_IDS order), or null if anything is off. */
export function parseSave(raw: unknown): SaveV1 | null {
  if (!isPlainRecord(raw) || !hasExactKeys(raw, SAVE_KEYS) || raw.schema !== SAVE_SCHEMA) return null;
  return parseCare(raw);
}

function parseCare(raw: Record<string, unknown>): SaveV1 | null {
  const { rev, updatedAt, createdAt, device, build, householdId } = raw;
  if (!isCount(rev) || !isCount(updatedAt) || !isCount(createdAt)) return null;
  if (!isLabel(device) || !isLabel(build) || !(householdId === null || isLabel(householdId))) return null;
  const dogs = parseDogs(raw.dogs);
  const pantry = parsePantry(raw.pantry);
  const seen = parseSeen(raw.seen);
  if (!dogs || !pantry || !seen) return null;
  return { schema: SAVE_SCHEMA, rev, updatedAt, createdAt, device, build, householdId, dogs, pantry, seen };
}

/** An older visit may display shared Care and offer it as a file. No part
 * of this result is a writable device record, backup or online change. */
export function readNewerSave(raw: unknown): { readable: SaveV1 | null } | null {
  if (!isPlainRecord(raw) || !isCount(raw.schema)) return null;
  if (raw.schema > WALLET_SCHEMA) return { readable: null };
  if (raw.schema !== WALLET_SCHEMA || !hasExactKeys(raw, WALLET_KEYS) || !isCount(raw.earned)) return null;
  const care = parseCare(raw);
  const { owned, placement } = raw;
  if (!care || !isPlainRecord(owned) || Object.keys(owned).length > MAX_ITEM_IDS) return null;
  const counts = new Map<string, number>();
  for (const [id, item] of Object.entries(owned)) {
    if (!RECORD_KEY.test(id) || !isPlainRecord(item) || !hasExactKeys(item, ['count', 'paid'])) return null;
    if (!isCount(item.count) || item.count < 1 || item.count > MAX_OWNED || !isCount(item.paid)) return null;
    counts.set(id, item.count);
  }
  if (placement === null) return { readable: care };
  if (!isPlainRecord(placement) || !isCount(placement.chosenAt)) return null;
  const { placed } = placement;
  if (hasExactKeys(placement, ['chosenAt', 'placed']) && isArrangement(placed)) {
    for (const { piece, copy } of placed) {
      if (isItemId(piece) && (counts.get(piece) ?? 0) < copy) return null;
    }
    return { readable: care };
  }
  return laterArrangement(placed, counts) ? { readable: null } : null;
}

/** A later catalogue or extra placement fields protect the whole copy only
 * when every known field and the original copy identities still check out. */
function laterArrangement(placed: unknown, counts: ReadonlyMap<string, number>): boolean {
  if (!Array.isArray(placed) || placed.length > MAX_PLACED) return false;
  const seen = new Set<string>();
  for (const row of placed) {
    if (!isPlainRecord(row) || !isPlainRecord(row.cell)) return false;
    const { piece, copy, turns, cell } = row;
    if (typeof piece !== 'string' || !isCount(copy)) return false;
    const original = isSpotId(piece);
    if (!original) {
      const count = counts.get(piece);
      if (count === undefined) {
        // A later original has just one copy and no purchase. Today's shop
        // pieces still need an entry, even when a placement has extra fields.
        if (isItemId(piece) || copy !== 1 || !RECORD_KEY.test(piece)) return false;
      } else if (copy > count) return false;
    }
    const key = `${piece}:${copy}`;
    if (seen.has(key)) return false;
    seen.add(key);
    // Check cells, copies and turns even for a later piece. A known fixed
    // original stays fixed. This stand-in is never part of the save.
    const known = original || isItemId(piece) ? piece : ITEM_IDS[0];
    if (!isArrangement([{ piece: known, copy, turns, cell: { x: cell.x, z: cell.z } }])) return false;
  }
  return true;
}

/** Hold later schemas and complete shape 2 records, including later room
 * choices. A new food id or wider bounds will need a later schema. */
export function isFutureSave(raw: unknown): boolean {
  return readNewerSave(raw) !== null;
}

function parseDogs(raw: unknown): Record<DogId, DogProgress> | null {
  if (!isPlainRecord(raw)) return null;
  const ids = Object.keys(raw).sort();
  if (ids.length > MAX_DOGS || !ids.every(isDogKey)) return null;
  const dogs: Record<DogId, DogProgress> = {};
  for (const id of ids) {
    const entry = parseDogProgress(raw[id]);
    if (!entry) return null;
    dogs[id] = entry;
  }
  return dogs;
}

function parseDogProgress(raw: unknown): DogProgress | null {
  if (!isPlainRecord(raw) || !hasExactKeys(raw, DOG_KEYS)) return null;
  const { bond, meals, drinks, pets, plays, outfit, outfitChosenAt } = raw;
  if (!isCount(bond) || !isCount(meals) || !isCount(drinks) || !isCount(pets) || !isCount(plays)) return null;
  if (!isOutfitChoice(outfit) || !isCount(outfitChosenAt)) return null;
  return { bond, meals, drinks, pets, plays, outfit, outfitChosenAt };
}

function parsePantry(raw: unknown): Partial<Record<FoodId, number>> | null {
  if (!isPlainRecord(raw) || !Object.keys(raw).every(isFoodId)) return null;
  const pantry: Partial<Record<FoodId, number>> = {};
  for (const food of FOOD_IDS) {
    if (!Object.hasOwn(raw, food)) continue;
    const count = raw[food];
    if (!isCount(count)) return null;
    pantry[food] = count;
  }
  return pantry;
}

function parseSeen(raw: unknown): string[] | null {
  if (!Array.isArray(raw)) return null;
  // Array.from turns holes in a sparse array into undefined, which the id check then rejects.
  const items: unknown[] = Array.from(raw);
  if (items.length > MAX_SEEN || !items.every(isSeenId)) return null;
  const seen = (items as string[]).sort();
  return new Set(seen).size === seen.length ? seen : null;
}

/** Equal saves give equal text: object keys are sorted and `seen` is compared as the set it is. */
export function canonicalJson(save: SaveV1): string {
  return stableJson({ ...save, seen: [...new Set(save.seen)].sort() });
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map((item: unknown) => stableJson(item)).join(',')}]`;
  if (typeof value === 'object' && value !== null) {
    const record = value as Record<string, unknown>;
    const fields = Object.keys(record)
      .sort()
      .filter((key) => record[key] !== undefined)
      .map((key) => `${JSON.stringify(key)}:${stableJson(record[key])}`);
    return `{${fields.join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}
