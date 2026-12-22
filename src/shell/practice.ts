/** G24. Read the active save once per world. The view and HUD keep just the gate choices. */
import type { GameFeatures } from '../config/gates';
import type { DogPack } from '../dogs/types';
import { dogEntry } from '../save/schema';
import type { SaveV1 } from '../save/types';
import type { SimContext } from '../sim/types';

export function withPractice(
  features: GameFeatures, packs: readonly DogPack[], readSave: () => SaveV1 | undefined,
): NonNullable<SimContext['features']> {
  if (features['play.fetchPractice'] !== 'practice') return features;
  // Completed games include play each dog began. An absent entry is the same as zero.
  const save = readSave();
  if (!save) return features;
  const played = packs.flatMap(({ id }) => {
    const plays = dogEntry(save.dogs, id)?.plays ?? 0;
    return plays > 0 ? [[id, 1 - Math.exp(-plays / 25)] as const] : [];
  });
  return played.length ? Object.freeze({ ...features, practice: Object.freeze(Object.fromEntries(played)) }) : features;
}
