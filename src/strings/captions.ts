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

/** A caption with how firmly it holds the line: a direct answer to the player is never covered at once by a passing moment. */
export interface StepCaption {
  readonly text: string;
  /** It answers something the player asked for (a toss with no clear spot just now). */
  readonly answer: boolean;
}

/**
 * The one line a step's events give: an answer to the player's own request (a toss with no clear spot,
 * 'no-room') before any passing moment in the same step, which would otherwise cover it at once;
 * otherwise the latest moment's line, as ever. Null when nothing in the step has a line.
 */
export function stepCaption(events: readonly SimEvent[], nameOf: (id: string) => string, options: CaptionOptions = {}): StepCaption | null {
  let latest: string | null = null;
  for (const event of events) {
    const line = captionFor(event, nameOf, options);
    if (!line) continue;
    if (event.kind === 'no-room') return { text: line, answer: true };
    latest = line;
  }
  return latest === null ? null : { text: latest, answer: false };
}
