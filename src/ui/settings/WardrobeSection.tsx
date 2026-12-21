/**
 * The Wardrobe: an outfit choice for each dog at home whose pack has outfits, each with the dog's
 * mark beside the name. The room choice keeps the section in Settings. G20 uses the same
 * choices in the close view. "Follow the seasons" uses the pack's calendar (D20).
 * A manual choice wins until changed. Every choice writes through
 * GameActions.setOutfit, and a new dog pack with outfits appears here with no UI change.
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

export function WardrobeSection() {
  const { hud, actions } = useUi();
  const dressed = useComputed(() => (hud.value.features?.['home.closeUp'] ?? 'room') === 'room'
    ? hud.value.dogs.filter((dog) => dog.outfits.length > 0) : []);
  if (dressed.value.length === 0) return null;
  return (
    <section class="nd-section" data-testid="settings-wardrobe">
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
