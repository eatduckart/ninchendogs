/**
 * "Who's home today" (gate G1): everyone, or any non-empty group of dogs from the roster.
 * Pure, so the rule that the home is never empty is checked in one place. A choice that
 * names every dog is always stored as 'all', so a dog added to the roster later is home too.
 */
import type { DogId } from '../../dogs/types';

export type HomeChoice = 'all' | readonly DogId[];

/** The dogs at home, in roster order. Ids no longer in the roster are ignored. */
export function dogsAtHome(choice: HomeChoice, roster: readonly DogId[]): DogId[] {
  if (choice === 'all') return [...roster];
  const picked = roster.filter((id) => choice.includes(id));
  return picked.length > 0 ? picked : [...roster];
}

function fromDogs(dogs: readonly DogId[], roster: readonly DogId[]): HomeChoice {
  const picked = roster.filter((id) => dogs.includes(id));
  return picked.length === 0 || picked.length === roster.length ? 'all' : picked;
}

/** Whether this dog's tile may be unticked: only while another dog stays ticked. */
export function canUntick(choice: HomeChoice, roster: readonly DogId[], id: DogId): boolean {
  const home = dogsAtHome(choice, roster);
  return home.includes(id) && home.length > 1;
}

/** Ticks a dog, or unticks it while another stays ticked; otherwise the choice is unchanged. */
export function toggleDog(choice: HomeChoice, roster: readonly DogId[], id: DogId): HomeChoice {
  if (!roster.includes(id)) return choice;
  const home = dogsAtHome(choice, roster);
  if (!home.includes(id)) return fromDogs([...home, id], roster);
  if (!canUntick(choice, roster, id)) return choice;
  return fromDogs(home.filter((dog) => dog !== id), roster);
}

export function sameChoice(a: HomeChoice, b: HomeChoice): boolean {
  if (a === 'all' || b === 'all') return a === b;
  return a.length === b.length && a.every((id, i) => id === b[i]);
}
