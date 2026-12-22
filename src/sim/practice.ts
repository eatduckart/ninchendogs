/** G24. A tossed toy has two happy endings. The caller uses the draws it already has. */
import type { DogPack } from '../dogs/types';
import { clamp } from './math';
import type { DogState, SimContext } from './types';

const RETURN_CAP = 0.98;

export function fetchOdds(
  dog: Pick<DogState, 'id' | 'attentive'>, pack: DogPack, features: SimContext['features'],
): { readonly bring: number; readonly detour: number; readonly soloDetour: number } {
  const { sociability, focus } = pack.personality;
  const bring = 0.4 + sociability * 0.6;
  const detour = (1 - focus) * 0.5;
  if (features?.['play.fetchPractice'] !== 'practice') return { bring, detour, soloDetour: detour };
  const practice = features.practice?.[dog.id] ?? 0;
  const learned = Number.isFinite(practice) ? clamp(practice, 0, 1) : 0;
  // Use a share of the room above the usual chance, so a keen retriever still gets solo play.
  // A return also takes a little more direct route to the toy, using the same detour draw.
  const gain = 0.25 * learned + 0.1 * clamp(dog.attentive, 0, 1);
  return { bring: Math.min(RETURN_CAP, bring + (1 - bring) * gain), detour: detour * (1 - gain), soloDetour: detour };
}
