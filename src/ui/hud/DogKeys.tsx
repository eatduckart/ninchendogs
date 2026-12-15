/**
 * One button per dog at home that opens the dog's card, for keyboard, switch and screen-reader
 * users (touch players tap the dog itself). The home shows nothing on screen (gate G3), so the
 * row stays visually hidden until one of its buttons has focus, then shows near the top. Drawn
 * from the HudModel alone, so a new dog pack appears here with no UI change.
 */
import type { DogId } from '../../dogs/types';
import { en as s } from '../../strings/en';
import type { DogChip } from '../types';

export function DogKeys({ dogs, onOpen }: {
  readonly dogs: readonly DogChip[];
  readonly onOpen: (dog: DogId, from: HTMLElement) => void;
}) {
  if (dogs.length === 0) return null;
  return (
    <ul class="nd-dog-keys" aria-label={s.hud.dogs}>
      {dogs.map((dog) => (
        <li key={dog.id}>
          <button
            type="button"
            class="nd-button"
            data-variant="outline"
            data-testid={`dog-open-${dog.id}`}
            onClick={(event) => onOpen(dog.id, event.currentTarget)}
          >
            {s.dogCard.open(dog.name)}
          </button>
        </li>
      ))}
    </ul>
  );
}
