/**
 * Seeded generators for the save property tests (test-only; nothing in the game imports this).
 * Small value pools make ties and overlaps common, which is where merge bugs hide.
 */
import { FOOD_IDS, type FoodId } from '../game/ids';
import type { SimEvent } from '../sim/types';
import { SAVE_SCHEMA, type DogProgress, type SaveV1 } from './types';

export type Rand = () => number;

/** mulberry32: tiny and deterministic for a given seed. */
export function seeded(seed: number): Rand {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const upTo = (r: Rand, max: number): number => Math.floor(r() * (max + 1));
export const pick = <T>(r: Rand, items: readonly T[]): T => items[Math.floor(r() * items.length)] as T;

/** Neutral ids: no test ever names a real dog. 'constructor' checks that inherited names are never read as entries. */
export const DOG_POOL = ['dog-a', 'dog-b', 'dog-c', 'constructor'] as const;
const ODD_DOG_IDS = ['', 'not a dog id', '__proto__', '-leading-dash'] as const;
const OUTFITS = ['seasonal', 'none', 'sweater', 'scarf'] as const;
const DEVICES = ['device-a', 'device-b'] as const;
const BUILDS = ['build-1', 'build-2'] as const;
const HOUSEHOLDS = [null, 'home-1', 'home-2'] as const;
export const SEEN_POOL = ['first-meal', 'first-play', 'hint.call', 'hint.feed', 'hint.pet', 'hint.water'] as const;
const CARE = ['meal', 'drink', 'pet', 'play'] as const;
/** The fields of a dog's progress that may only ever go up. */
export const COUNTER_KEYS = ['bond', 'meals', 'drinks', 'pets', 'plays'] as const;

export function randomDog(r: Rand): DogProgress {
  return {
    bond: upTo(r, 6),
    meals: upTo(r, 4),
    drinks: upTo(r, 4),
    pets: upTo(r, 4),
    plays: upTo(r, 4),
    outfit: pick(r, OUTFITS),
    outfitChosenAt: upTo(r, 3),
  };
}

export function randomSave(r: Rand): SaveV1 {
  const dogs: Record<string, DogProgress> = {};
  for (const id of DOG_POOL) if (r() < 0.6) dogs[id] = randomDog(r);
  const pantry: Partial<Record<FoodId, number>> = {};
  for (const food of FOOD_IDS) if (r() < 0.4) pantry[food] = upTo(r, 3);
  const createdAt = upTo(r, 3);
  return {
    schema: SAVE_SCHEMA,
    rev: upTo(r, 4),
    updatedAt: createdAt + upTo(r, 3),
    createdAt,
    device: pick(r, DEVICES),
    build: pick(r, BUILDS),
    householdId: pick(r, HOUSEHOLDS),
    dogs,
    pantry,
    seen: SEEN_POOL.filter(() => r() < 0.4),
  };
}

/** Every kind of sim event, mostly for pool dogs and sometimes for ids a save cannot hold. */
export function randomEvents(r: Rand, count: number): SimEvent[] {
  const events: SimEvent[] = [];
  for (let i = 0; i < count; i++) {
    const dog = r() < 0.9 ? pick(r, DOG_POOL) : pick(r, ODD_DOG_IDS);
    switch (upTo(r, 7)) {
      case 0:
      case 1:
      case 2:
        events.push({ kind: 'care', dog, what: pick(r, CARE) });
        break;
      case 3:
        events.push({ kind: 'eat', dog, food: pick(r, FOOD_IDS) });
        break;
      case 4:
        events.push({ kind: 'snub', dog, food: pick(r, FOOD_IDS) });
        break;
      case 5:
        events.push({ kind: 'petted', dog, region: 'head' });
        break;
      case 6:
        events.push({ kind: 'greet', dog });
        break;
      default:
        events.push({ kind: 'mood', dog, mood: 'content' });
    }
  }
  return events;
}
