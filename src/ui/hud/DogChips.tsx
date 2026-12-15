/**
 * One chip per dog at home (gate G3, decided: wants show nothing on screen; the dogs show them
 * in how they move, and soft captions say what happens). A chip is the dog's name, which calls
 * that dog over, with a Pet button beside it: one slow stroke along the back for anyone not
 * using touch (keyboard, switch access). No picture, word or mark here rises or fades with a
 * dog's state. Every chip is drawn from the HudModel alone, so a new dog pack appears here with
 * no UI change.
 */
import type { DogId } from '../../dogs/types';
import { en as s } from '../../strings/en';
import { PET_ICON } from '../icons';
import type { DogChip } from '../types';

export function DogChips({ dogs, onCall, onPet }: {
  readonly dogs: readonly DogChip[];
  readonly onCall: (dog: DogId) => void;
  readonly onPet: (dog: DogId) => void;
}) {
  return (
    <ul class="nd-chips" aria-label={s.hud.dogs}>
      {dogs.map((dog) => (
        <li key={dog.id} class="nd-chip-group">
          <button
            type="button"
            class="nd-chip"
            data-testid={`dog-chip-${dog.id}`}
            aria-label={s.hud.chip(dog.name)}
            onClick={() => onCall(dog.id)}
          >
            {dog.name}
          </button>
          <button
            type="button"
            class="nd-chip nd-chip-pet"
            data-testid={`pet-${dog.id}`}
            aria-label={s.hud.petDog(dog.name)}
            onClick={() => onPet(dog.id)}
          >
            <PET_ICON aria-hidden="true" />
            <span>{s.hud.pet}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
