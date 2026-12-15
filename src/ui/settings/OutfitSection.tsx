/**
 * An outfit choice for each dog at home whose pack has outfits; nothing at all otherwise.
 * "Follow the seasons" lets the pack's calendar pick; a manual choice wins until changed. The
 * same choice sits in each dog's card; both write through GameActions.setOutfit.
 */
import { useComputed } from '@preact/signals';
import type { OutfitChoice } from '../../dogs/types';
import { en as s, outfitLabel } from '../../strings/en';
import { useUi } from '../context';
import { MarkGroup } from '../DogMark';
import type { DogChip } from '../types';
import { Choices, type ChoiceOption } from './controls';

const FIXED_CHOICES: readonly ChoiceOption<OutfitChoice>[] = [
  { id: 'seasonal', label: outfitLabel('outfit.seasonal') },
  { id: 'none', label: outfitLabel('outfit.none') },
];

export function outfitOptions(dog: DogChip): ChoiceOption<OutfitChoice>[] {
  const own = dog.outfits
    .filter((outfit) => !FIXED_CHOICES.some((fixed) => fixed.id === outfit.id))
    .map((outfit) => ({ id: outfit.id, label: outfitLabel(outfit.labelKey) }));
  return [...FIXED_CHOICES, ...own];
}

export function OutfitSection() {
  const { hud, actions } = useUi();
  const dressed = useComputed(() => hud.value.dogs.filter((dog) => dog.outfits.length > 0));
  if (dressed.value.length === 0) return null;
  return (
    <section class="nd-section">
      <h3 class="nd-subtitle">{s.outfits.title}</h3>
      <MarkGroup>
        {dressed.value.map((dog) => (
          <Choices
            key={dog.id}
            legend={s.outfits.forDog(dog.name)}
            mark={dog.mark}
            value={dog.outfit}
            options={outfitOptions(dog)}
            onChange={(choice) => actions.setOutfit(dog.id, choice)}
          />
        ))}
      </MarkGroup>
    </section>
  );
}
