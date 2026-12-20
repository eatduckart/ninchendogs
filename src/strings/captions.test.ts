import { describe, expect, test } from 'vitest';
import { HABIT_IDS, LATER_HABIT_IDS, type HabitId } from '../dogs/types';
import { FOOD_IDS, TOY_IDS } from '../game/ids';
import type { PetRegion, SimEvent } from '../sim/types';
import { captionFor, NEW_HABIT_LINES, stepCaption } from './captions';
import { en } from './en';
import { lintText } from './lint';

const names: Readonly<Record<string, string>> = { a: 'Nova', b: 'Juniper' };
const nameOf = (id: string) => names[id] ?? 'Someone';

describe('captionFor', () => {
  const captioned: SimEvent[] = [
    { kind: 'greet', dog: 'a' },
    { kind: 'eat', dog: 'a', food: 'salmon' },
    { kind: 'drink', dog: 'b' },
    { kind: 'petted', dog: 'a', region: 'chin' },
    { kind: 'pickup', dog: 'b', toy: 'purple-chicken' },
    { kind: 'drop', dog: 'b', toy: 'rope' },
  ];

  test.each(captioned)('$kind gets a warm third-person line that names the dog', (event) => {
    const line = captionFor(event, nameOf);
    expect(line).not.toBeNull();
    expect(line).toMatch(/^(Nova|Juniper) /);
    expect(line).toMatch(/\.$/);
    expect(lintText(line ?? '')).toEqual([]);
  });

  test('a refill answers the player without saying a dog drank', () => {
    const refill = { kind: 'water-served' } as const;
    const text = 'Fresh water is in the bowl.';
    expect(captionFor(refill, nameOf)).toBe(text);
    expect(stepCaption([{ kind: 'greet', dog: 'a' }, refill, { kind: 'drink', dog: 'b' }], nameOf)).toEqual({ text, kind: 'answer' });
  });

  test('a stroke stays readable during passing moments without covering a refill or toss answer', () => {
    const stroke = { kind: 'petted', dog: 'a', region: 'chin' } as const;
    const pickup = { kind: 'pickup', dog: 'b', toy: 'rope' } as const;
    const paw = { kind: 'habit', dog: 'a', habit: 'paw-grumble' } as const;
    for (const event of [stroke, paw]) {
      const text = captionFor(event, nameOf);
      expect(text).not.toBeNull();
      expect(stepCaption([event, pickup], nameOf)).toEqual({ text, kind: 'stroke' });
      expect(stepCaption([pickup, event], nameOf)).toEqual({ text, kind: 'stroke' });
    }
    for (const event of [{ kind: 'water-served' }, { kind: 'no-room', toy: 'ball' }] as const) {
      expect(stepCaption([stroke, event, pickup], nameOf)).toEqual({ text: captionFor(event, nameOf), kind: 'answer' });
    }
    expect(stepCaption([pickup], nameOf)?.kind).toBe('moment');
  });

  test('quiet events have no caption', () => {
    const quiet: SimEvent[] = [
      { kind: 'mood', dog: 'a', mood: 'sleepy' },
      { kind: 'want', dog: 'a', want: 'snack' },
      { kind: 'want', dog: 'a', want: null },
      { kind: 'cue', dog: null, cue: 'bowl' },
      { kind: 'care', dog: 'a', what: 'meal' },
    ];
    for (const event of quiet) expect(captionFor(event, nameOf), event.kind).toBeNull();
  });

  test('the dog in the event is the dog in the line', () => {
    expect(captionFor({ kind: 'drink', dog: 'b' }, nameOf)).toBe('Juniper has a drink of fresh water.');
    expect(captionFor({ kind: 'greet', dog: 'unknown' }, nameOf)).toBe('Someone comes over to say hello.');
  });

  test('food and toys are named the way a sentence needs', () => {
    for (const food of FOOD_IDS) {
      expect(captionFor({ kind: 'eat', dog: 'a', food }, nameOf)).toContain(` ${en.foodNouns[food]}.`);
    }
    for (const toy of TOY_IDS) {
      expect(captionFor({ kind: 'pickup', dog: 'a', toy }, nameOf)).toContain(` ${en.toyNouns[toy]}.`);
      const noRoom = captionFor({ kind: 'no-room', toy }, nameOf);
      expect(noRoom).toContain(` ${en.toyNouns[toy]} `);
      expect(lintText(noRoom ?? '')).toEqual([]);
    }
  });

  test('every petting region has its own line', () => {
    const regions: readonly PetRegion[] = ['head', 'chin', 'back', 'belly'];
    const lines = regions.map((region) => captionFor({ kind: 'petted', dog: 'a', region }, nameOf));
    expect(new Set(lines).size).toBe(regions.length);
  });

  test('a stroke on the back paws is quiet: a dog who minds it says so through its habit', () => {
    expect(captionFor({ kind: 'petted', dog: 'a', region: 'paws' }, nameOf)).toBeNull();
    expect(captionFor({ kind: 'habit', dog: 'a', habit: 'paw-grumble' }, nameOf)).toBe('Nova tucks those back paws away with a soft little grumble.');
  });

  test('each habit that shows today has its own warm line naming the dog', () => {
    const shown = HABIT_IDS.filter((habit) => !(LATER_HABIT_IDS as readonly HabitId[]).includes(habit));
    const lines = shown.map((habit) => captionFor({ kind: 'habit', dog: 'b', habit }, nameOf, { newHabitLines: true }));
    expect(new Set(lines).size).toBe(shown.length);
    for (const line of lines) {
      expect(line).toMatch(/^Juniper [a-z].*\.$/);
      expect(lintText(line ?? '')).toEqual([]);
    }
    expect(captionFor({ kind: 'habit', dog: 'b', habit: 'begging' }, nameOf)).toBe('Juniper is hoping for a taste.');
    expect(captionFor({ kind: 'habit', dog: 'b', habit: 'keep-away' }, nameOf)).toBe("Juniper trots off with the toy, hoping you'll give chase.");
    expect(captionFor({ kind: 'habit', dog: 'b', habit: 'attention-bark' }, nameOf)).toBe('Juniper gives a little bark for some attention.');
  });

  test('the newer habit lines stay quiet until the owner has read the copy (gate G1), and show when switched on', () => {
    expect(NEW_HABIT_LINES).toEqual(['paws-up-greet', 'lap-rest', 'play-flee', 'touching-nap']);
    for (const habit of NEW_HABIT_LINES) {
      expect(captionFor({ kind: 'habit', dog: 'a', habit }, nameOf), habit).toBeNull();
      expect(captionFor({ kind: 'habit', dog: 'a', habit }, nameOf, { newHabitLines: true }), habit).toMatch(/^Nova /);
    }
    // The lines already read stay on either way.
    expect(captionFor({ kind: 'habit', dog: 'b', habit: 'begging' }, nameOf)).toBe('Juniper is hoping for a taste.');
  });

  test('habits kept for walks stay quiet until walks arrive', () => {
    for (const habit of LATER_HABIT_IDS) expect(captionFor({ kind: 'habit', dog: 'a', habit }, nameOf)).toBeNull();
  });

  test('no caption is ever in the first person', () => {
    const lines = [
      ...FOOD_IDS.map((food) => captionFor({ kind: 'eat', dog: 'a', food }, nameOf)),
      ...TOY_IDS.flatMap((toy) => [
        captionFor({ kind: 'pickup', dog: 'a', toy }, nameOf),
        captionFor({ kind: 'drop', dog: 'a', toy }, nameOf),
        captionFor({ kind: 'no-room', toy }, nameOf),
      ]),
      captionFor({ kind: 'greet', dog: 'a' }, nameOf),
      captionFor({ kind: 'drink', dog: 'a' }, nameOf),
      captionFor({ kind: 'water-served' }, nameOf),
    ];
    for (const line of lines) {
      expect(lintText(line ?? '').map((p) => p.rule), line ?? '').not.toContain('first person');
      expect(line).not.toMatch(/["“”]/);
    }
  });
});
