/**
 * How play adds to a save. Everything here only adds: counters and bond go up, hints are
 * remembered, and a new outfit choice is stamped later than the one it replaces. The same
 * rules hold for every dog. Wants and moods are never saved, so time away changes nothing.
 * Each function returns the very same save when nothing changed.
 */
import type { DogId, OutfitChoice } from '../dogs/types';
import type { SimEvent } from '../sim/types';
import { EMPTY_DOG_PROGRESS, MAX_DOGS, MAX_SEEN, bump, clock, dogEntry, isDogKey, isOutfitChoice, isSeenId } from './schema';
import type { DogProgress, SaveV1 } from './types';

type CareEvent = Extract<SimEvent, { readonly kind: 'care' }>;
type Mutable<T> = { -readonly [K in keyof T]: T[K] };

const COUNTER_FOR: Readonly<Record<CareEvent['what'], 'meals' | 'drinks' | 'pets' | 'plays'>> = {
  meal: 'meals',
  drink: 'drinks',
  pet: 'pets',
  play: 'plays',
};

/**
 * Counts each completed care moment (the sim's `care` event, one per moment) and deepens that
 * dog's bond by one step. A dog's entry is created on its first care, so a new pack needs no
 * save changes. Every other event is for the UI and audio and is ignored here.
 */
export function applyEvents(save: SaveV1, events: readonly SimEvent[], now: number): SaveV1 {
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
export function markSeen(save: SaveV1, id: string): SaveV1 {
  if (!isSeenId(id) || save.seen.includes(id) || save.seen.length >= MAX_SEEN) return save;
  return { ...save, seen: [...save.seen, id].sort() };
}

/**
 * Records a player's outfit choice. The stamp is always later than the previous choice, even
 * when the device clock went back, so the merge keeps this choice rather than the older one.
 */
export function chooseOutfit(save: SaveV1, dog: DogId, choice: OutfitChoice, now: number): SaveV1 {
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

/** The outfit to show: the player's choice once one was made, otherwise the pack's default. */
export function outfitChoice(save: SaveV1, dog: DogId, packDefault: OutfitChoice): OutfitChoice {
  const entry = dogEntry(save.dogs, dog);
  return entry && entry.outfitChosenAt > 0 ? entry.outfit : packDefault;
}
