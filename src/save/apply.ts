/**
 * How play adds to a save. Everything here only adds: counters and bond go up, hints are
 * remembered, and a new outfit choice is stamped later than the one it replaces. The same
 * rules hold for every dog. Wants and moods are never saved, so time away changes nothing.
 * Each function returns the very same save when nothing changed.
 */
import type { DogId, OutfitChoice } from '../dogs/types';
import type { ItemId } from '../game/ids';
import { isArrangement, isItemId, MAX_OWNED, type Arrangement } from '../game/items';
import type { SimEvent } from '../sim/types';
import { EMPTY_DOG_PROGRESS, MAX_DOGS, MAX_SEEN, bump, clock, dogEntry, isDogKey, isOutfitChoice, isSeenId, stableJson } from './schema';
import type { DogProgress, Save } from './types';
import { withWallet } from './wallet';

type CareEvent = Extract<SimEvent, { readonly kind: 'care' }>;
type Mutable<T> = { -readonly [K in keyof T]: T[K] };

const COUNTER_FOR: Readonly<Record<CareEvent['what'], 'meals' | 'drinks' | 'pets' | 'plays'>> = {
  meal: 'meals',
  drink: 'drinks',
  pet: 'pets',
  play: 'plays',
};

/** Provisional amounts for G14. Only completed actions started by the player reach this list. */
const CARE_AMOUNTS: Readonly<Record<CareEvent['what'], number>> = {
  meal: 1,
  drink: 1,
  pet: 1,
  play: 1,
};

export function earn(save: Save, actions: readonly CareEvent['what'][], now: number): Save {
  if (!actions.length) return save;
  const wallet = withWallet(save);
  let earned = wallet.earned;
  for (const action of actions) earned = Math.min(Number.MAX_SAFE_INTEGER, earned + CARE_AMOUNTS[action]);
  if (earned === wallet.earned) return save;
  return { ...wallet, earned, updatedAt: Math.max(wallet.updatedAt, clock(now)) };
}

/**
 * Adds one accepted piece and the price shown when it was confirmed. The store may run this again
 * on a newer record or in a separate visit, so it only ever adds to the record it is given and
 * never checks the balance again: an accepted piece is kept. At the limit nothing is added or paid.
 */
export function addPiece(save: Save, id: ItemId, price: number, now: number): Save {
  const wallet = withWallet(save);
  const { count, paid } = wallet.owned[id] ?? { count: 0, paid: 0 };
  if (count >= MAX_OWNED) return save;
  return {
    ...wallet, owned: { ...wallet.owned, [id]: { count: count + 1, paid: paid + price } },
    updatedAt: Math.max(wallet.updatedAt, clock(now)),
  };
}

/**
 * Counts each completed care moment (the sim's `care` event, one per moment) and deepens that
 * dog's bond by one step. A dog's entry is created on its first care, so a new pack needs no
 * save changes. Every other event is for the UI and audio and is ignored here.
 */
export function applyEvents(save: Save, events: readonly SimEvent[], now: number): Save {
  let dogs: Record<DogId, DogProgress> | null = null;
  for (const event of events) {
    if (event.kind !== 'care' || !isDogKey(event.dog)) continue;
    const known = dogs ?? save.dogs;
    const before = dogEntry(known, event.dog);
    if (!before && Object.keys(known).length >= MAX_DOGS) continue;
    const entry: Mutable<DogProgress> = { ...(before ?? EMPTY_DOG_PROGRESS) };
    const counter = COUNTER_FOR[event.what];
    entry.bond = bump(entry.bond);
    entry[counter] = bump(entry[counter]);
    dogs ??= { ...save.dogs };
    dogs[event.dog] = entry;
  }
  return dogs ? { ...save, dogs, updatedAt: Math.max(save.updatedAt, clock(now)) } : save;
}

/** Remembers that a first-run hint or milestone was shown. Unknown-shaped ids are ignored. */
export function markSeen(save: Save, id: string): Save {
  if (!isSeenId(id) || save.seen.includes(id) || save.seen.length >= MAX_SEEN) return save;
  return { ...save, seen: [...save.seen, id].sort() };
}

/**
 * Records a player's outfit choice. The stamp is always later than the previous choice, even
 * when the device clock went back, so the merge keeps this choice rather than the older one.
 */
export function chooseOutfit(save: Save, dog: DogId, choice: OutfitChoice, now: number): Save {
  if (!isDogKey(dog) || !isOutfitChoice(choice)) return save;
  const before = dogEntry(save.dogs, dog);
  if (before && before.outfitChosenAt > 0 && before.outfit === choice) return save;
  if (!before && Object.keys(save.dogs).length >= MAX_DOGS) return save;
  const entry = before ?? EMPTY_DOG_PROGRESS;
  const outfitChosenAt = Math.max(clock(now), bump(entry.outfitChosenAt));
  return {
    ...save,
    dogs: { ...save.dogs, [dog]: { ...entry, outfit: choice, outfitChosenAt } },
    updatedAt: Math.max(save.updatedAt, clock(now)),
  };
}

/** The stamp for a room arranged now: later than the one it follows, even when the device clock went back. */
export function roomStamp(save: Save, now: number): number {
  return Math.max(clock(now), bump(withWallet(save).placement?.chosenAt ?? 0));
}

/**
 * Keeps the whole arrangement as one choice (G15). Take the stamp once, when the player chooses: run
 * again over what another tab stored, a later choice there stays. A list with a piece this save does
 * not own is not its room, and leaves it as it is. Nothing owned or earned is touched.
 */
export function arrangeRoom(save: Save, placed: Arrangement, chosenAt: number): Save {
  const wallet = withWallet(save), before = wallet.placement;
  if (!isArrangement(placed) || (before && before.chosenAt >= chosenAt)) return save;
  if (placed.some(({ piece, copy }) => isItemId(piece) && (Object.hasOwn(wallet.owned, piece) ? wallet.owned[piece]!.count : 0) < copy)) return save;
  if (stableJson(before?.placed ?? []) === stableJson(placed)) return save;
  return { ...wallet, placement: { chosenAt, placed }, updatedAt: Math.max(wallet.updatedAt, clock(chosenAt)) };
}

/** The outfit to show: the player's choice once one was made, otherwise the pack's default. */
export function outfitChoice(save: Save, dog: DogId, packDefault: OutfitChoice): OutfitChoice {
  const entry = dogEntry(save.dogs, dog);
  return entry && entry.outfitChosenAt > 0 ? entry.outfit : packDefault;
}
