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

/**
 * The habit lines that wait on the owner's read of the copy (gate G1, switch `captions.newHabits`):
 * until then those moments pass without a line.
 */
export const NEW_HABIT_LINES: readonly HabitId[] = ['paws-up-greet', 'lap-rest', 'play-flee', 'touching-nap'];

export interface CaptionOptions {
  /** Gate G1's `captions.newHabits` switch: show the lines in NEW_HABIT_LINES. Off by default. */
  readonly newHabitLines?: boolean;
}

export function captionFor(event: SimEvent, nameOf: (id: string) => string, options: CaptionOptions = {}): string | null {
  const lines = en.captions;
  switch (event.kind) {
    case 'greet':
      return lines.greet(nameOf(event.dog));
    case 'eat':
      return lines.eat(nameOf(event.dog), en.foodNouns[event.food]);
    case 'drink':
      return lines.drink(nameOf(event.dog));
    case 'water-served':
      return lines.waterServed;
    case 'petted':
      // A stroke on the back paws is narrated by the dog's own habit, if it has one.
      return event.region === 'paws' ? null : lines.petted[event.region](nameOf(event.dog));
    case 'pickup':
      return lines.pickup(nameOf(event.dog), en.toyNouns[event.toy]);
    case 'drop':
      return lines.drop(nameOf(event.dog), en.toyNouns[event.toy]);
    case 'no-room':
      return lines.noRoom(en.toyNouns[event.toy]);
    case 'habit':
      if (!options.newHabitLines && NEW_HABIT_LINES.includes(event.habit)) return null;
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

/** A refill or toss answer has first place, then a stroke, then passing moments. */
export interface StepCaption {
  readonly text: string;
  readonly kind: 'answer' | 'stroke' | 'moment';
}

export function stepCaption(events: readonly SimEvent[], nameOf: (id: string) => string, options: CaptionOptions = {}): StepCaption | null {
  let latest: StepCaption | null = null;
  for (const event of events) {
    const text = captionFor(event, nameOf, options);
    if (!text) continue;
    if (event.kind === 'no-room' || event.kind === 'water-served') return { text, kind: 'answer' };
    if (event.kind === 'petted' || (event.kind === 'habit' && event.habit === 'paw-grumble')) {
      latest = { text, kind: 'stroke' };
    } else if (latest?.kind !== 'stroke') {
      latest = { text, kind: 'moment' };
    }
  }
  return latest;
}
