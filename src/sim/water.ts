/** G23. The water stays in this visit. Only time in the sim counts toward the next glance. */
import type { DogPack, DrinkFit } from '../dogs/types';
import { withinWatch, type Draft, type PlanEnv } from './plan';
import type { Mind } from './state';
import type { SimContext } from './types';

export const LOW_WATER = 0.28;
export const WATER_FLOOR = 0.14;
const GLANCES_PER_BOWL = 3;
const GLANCE_GAP_S = 90;
const GLANCE_S = 1.5;

export const drinkFit = (pack: DogPack, features: SimContext['features']): DrinkFit | undefined =>
  features?.['care.waterBowl'] === 'lively' ? pack.drink : undefined;

/**
 * The full-bowl glance and the low-water glance share the same comfortable head turn.
 * Neither changes the routine. Only a fresh low-water glance spends one of the bowl's turns.
 */
export function waterGlance(
  env: PlanEnv, d: Draft, glance: Mind['glance'], busy: boolean,
): Mind['glance'] {
  const { dog, now, scratch } = env;
  if (glance && !glance.water) return glance;
  const previous = scratch.lowWater;
  if (!glance || glance.low) {
    if (!env.drink || scratch.bowls.water > LOW_WATER) return null;
    if (!glance && (d.wants.drink < 0.3 || (previous &&
      (previous.count >= GLANCES_PER_BOWL || now - previous.at < GLANCE_GAP_S)))) return null;
  }
  const r = d.routine;
  const free = r.kind === 'idle' || r.kind === 'look' || r.kind === 'watch' || r.kind === 'wander' ||
    r.kind === 'beg' || (r.kind === 'player' && r.stage === 'stay') || (r.kind === 'rest' && r.posture !== 'nap');
  const at = env.layout.spots['water-bowl'];
  if (!free || busy || d.holding || dog.posture === 'nap' || dog.posturePhase === 'enter' || dog.posturePhase === 'exit' ||
    d.body.gesture || d.body.queue.length || dog.mind.pendingServing || !withinWatch(dog, at)) return null;
  if (glance) {
    if (now + 1e-9 >= glance.until) return null;
    if (glance.low && glance.at !== 'player' && now + 0.5 >= glance.until) return { ...glance, at: 'player' };
    return glance;
  }
  scratch.lowWater = { count: (previous?.count ?? 0) + 1, at: now };
  return { at, until: now + GLANCE_S, water: true, low: true };
}
