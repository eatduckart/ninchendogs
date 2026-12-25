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
  /** G29 adds alternate phrases to the selected line, without changing which events are heard. */
  readonly varied?: boolean;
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

type PhraseGroup = Exclude<keyof typeof en.captionAlternatives, 'petted'> | keyof typeof en.captionAlternatives.petted;
type Variation = { readonly alternatives: readonly string[] } & (
  | { readonly group: 'begging'; readonly dog: string }
  | { readonly group: Exclude<PhraseGroup, 'begging'> }
);

/** A refill or toss answer has first place, then a stroke, then passing moments. */
export interface StepCaption {
  readonly text: string;
  readonly kind: 'answer' | 'stroke' | 'moment';
  readonly variety?: Variation;
}

/** The same event and nouns as the original. Direct answers and held habits have no alternatives. */
function varietyFor(event: SimEvent, nameOf: (id: string) => string): StepCaption['variety'] {
  const other = en.captionAlternatives;
  switch (event.kind) {
    case 'pickup':
    case 'drop':
      return { group: event.kind, alternatives: other[event.kind](nameOf(event.dog), en.toyNouns[event.toy]) };
    case 'eat':
      return { group: event.kind, alternatives: other.eat(nameOf(event.dog), en.foodNouns[event.food]) };
    case 'drink':
      return { group: event.kind, alternatives: other.drink(nameOf(event.dog)) };
    case 'petted':
      if (event.region === 'paws') return undefined;
      return { group: event.region, alternatives: other.petted[event.region](nameOf(event.dog)) };
    case 'habit':
      if (event.habit !== 'begging') return undefined;
      return { group: event.habit, dog: event.dog, alternatives: other.begging(nameOf(event.dog)) };
    default:
      return undefined;
  }
}

export function stepCaption(events: readonly SimEvent[], nameOf: (id: string) => string, options: CaptionOptions = {}): StepCaption | null {
  let latest: StepCaption | null = null;
  let selected: SimEvent | undefined;
  for (const event of events) {
    const text = captionFor(event, nameOf, options);
    if (!text) continue;
    if (event.kind === 'no-room' || event.kind === 'water-served') return { text, kind: 'answer' };
    const stroke = event.kind === 'petted' || (event.kind === 'habit' && event.habit === 'paw-grumble');
    if (!stroke && latest?.kind === 'stroke') continue;
    selected = event;
    latest = { text, kind: stroke ? 'stroke' : 'moment' };
  }
  if (options.varied && latest && selected) {
    const variety = varietyFor(selected, nameOf);
    if (variety) return { ...latest, variety };
  }
  return latest;
}

/**
 * G29. Advance once when a line reaches the HUD. A refresh or another stroke
 * extending the same visible line keeps it steady for the live region too.
 * Each action suggests the next phrase across subjects and items. Each exact
 * sentence uses every form once per round, so two subjects can get the same
 * phrasing in a row. A new round starts with a different form for that sentence.
 */
export function createCaptionReader(looksAtPlayer: (id: string) => boolean): (line: StepCaption | null) => string | null {
  const next = new Map<PhraseGroup, number>();
  const used = new Map<string, number[]>();
  let current: string | null = null;
  let shown: string | null = null;
  return (line) => {
    if (!line?.variety) {
      current = null;
      return line?.text ?? null;
    }
    if (current === line.text) return shown;
    current = line.text;
    // A gesture can keep its own gaze. Check once, before using a phrase turn.
    if (line.variety.group === 'begging' && !looksAtPlayer(line.variety.dog)) {
      shown = line.text;
      return shown;
    }
    const { group, alternatives } = line.variety;
    const forms = [line.text, ...alternatives];
    const seen = used.get(current) ?? [];
    let index = (next.get(group) ?? 0) % forms.length;
    if (seen.length >= forms.length) {
      if (index === seen.at(-1)) index = (index + 1) % forms.length;
      seen.length = 0;
    }
    while (seen.includes(index)) index = (index + 1) % forms.length;
    seen.push(index);
    used.set(current, seen);
    next.set(group, index + 1);
    shown = forms[index];
    return shown;
  };
}
