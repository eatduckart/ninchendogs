/**
 * Turns a sim event into a short caption for the caption line and the live region.
 * Only moments a player would notice get a line; moods, wants, sound cues and care
 * bookkeeping stay quiet. Names come from the caller, so every dog pack is narrated alike.
 */
import type { HabitId } from '../dogs/types';
import type { SimEvent } from '../sim/types';
import { en } from './en';

/** Habits kept for later features (walks) have no line yet, so they stay quiet. */
const habitLines: Readonly<Partial<Record<HabitId, (name: string) => string>>> = en.captions.habits;

export function captionFor(event: SimEvent, nameOf: (id: string) => string): string | null {
  const lines = en.captions;
  switch (event.kind) {
    case 'greet':
      return lines.greet(nameOf(event.dog));
    case 'eat':
      return lines.eat(nameOf(event.dog), en.foodNouns[event.food]);
    case 'snub':
      return lines.snub(nameOf(event.dog), en.foodNouns[event.food]);
    case 'drink':
      return lines.drink(nameOf(event.dog));
    case 'petted':
      // A stroke on the back paws is narrated by the dog's own habit, if it has one.
      return event.region === 'paws' ? null : lines.petted[event.region](nameOf(event.dog));
    case 'pickup':
      return lines.pickup(nameOf(event.dog), en.toyNouns[event.toy]);
    case 'drop':
      return lines.drop(nameOf(event.dog), en.toyNouns[event.toy]);
    case 'habit':
      return habitLines[event.habit]?.(nameOf(event.dog)) ?? null;
    case 'mood':
    case 'want':
    case 'cue':
    case 'care':
      return null;
    default: {
      // A new kind of event will not compile here until it is given a caption or kept quiet.
      const unhandled: never = event;
      void unhandled;
      return null;
    }
  }
}
