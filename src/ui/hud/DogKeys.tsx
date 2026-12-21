/**
 * Pet, Call and, with G20, a closer look, for keyboard, switch and screen-reader players (touch
 * players stroke and tap the dogs themselves). The home shows nothing about the dogs (gate G3),
 * so the row stays visually hidden until one of its buttons has focus, then shows near the top
 * at full target size. Each button names its dog. Nothing on screen says how a dog seems or what
 * it would like, as sighted players see that in how the dogs move; for players who cannot see the
 * scene, each Pet button carries it as a description that only screen readers read. Drawn from the
 * HudModel alone, so a new dog pack appears here with no UI change.
 */
import type { DogId } from '../../dogs/types';
import { en as s } from '../../strings/en';
import { CARE_ICONS, PET_ICON } from '../icons';
import type { DogChip } from '../types';

/** How the dog seems and what it would like, in words, for the screen-reader description. */
export function aboutLine(dog: DogChip): string {
  const want = dog.want ? s.wants[dog.want](dog.name) : s.dogKeys.settled(dog.name);
  return `${s.dogKeys.seems(dog.name, s.moods[dog.mood])} ${want}`;
}

const CallIcon = CARE_ICONS.call;

export function DogKeys({ dogs, onPet, onCall, onCloseUp }: {
  readonly dogs: readonly DogChip[];
  readonly onPet: (dog: DogId, key: HTMLButtonElement) => void;
  readonly onCall?: (dog: DogId) => void;
  readonly onCloseUp?: (dog: DogId, key: HTMLButtonElement) => void;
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
            data-testid={`dog-pet-${dog.id}`}
            aria-describedby={`dog-about-${dog.id}`}
            onClick={event => onPet(dog.id, event.currentTarget)}
          >
            <PET_ICON aria-hidden="true" />
            {s.dogKeys.pet(dog.name)}
          </button>
          {onCall && (
            <button
              type="button"
              class="nd-button"
              data-variant="outline"
              data-testid={`dog-call-${dog.id}`}
              onClick={() => onCall(dog.id)}
            >
              <CallIcon aria-hidden="true" />
              {s.dogKeys.call(dog.name)}
            </button>
          )}
          {onCloseUp && (
            <button
              type="button"
              class="nd-button nd-close-key"
              id={`dog-close-up-${dog.id}`}
              data-variant="outline"
              data-testid={`dog-close-up-${dog.id}`}
              onClick={event => onCloseUp(dog.id, event.currentTarget)}
            >
              {s.dogKeys.closeUp(dog.name)}
            </button>
          )}
          <span id={`dog-about-${dog.id}`} class="nd-sr-only" data-testid={`dog-about-${dog.id}`}>
            {aboutLine(dog)}
          </span>
        </li>
      ))}
    </ul>
  );
}
