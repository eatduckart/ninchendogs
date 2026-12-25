import { describe, expect, test } from 'vitest';
import { HABIT_IDS, LATER_HABIT_IDS, type HabitId } from '../dogs/types';
import { FOOD_IDS, TOY_IDS } from '../game/ids';
import type { PetRegion, SimEvent } from '../sim/types';
import { captionFor, createCaptionReader, NEW_HABIT_LINES, stepCaption } from './captions';
import { en } from './en';
import { lintText } from './lint';

const names: Readonly<Record<string, string>> = { a: 'Nova', b: 'Juniper' };
const nameOf = (id: string) => names[id] ?? 'Someone';

describe('caption variety', () => {
  const pickup = { kind: 'pickup', dog: 'a', toy: 'rope' } as const;
  const stroke = { kind: 'petted', dog: 'b', region: 'back' } as const;
  const varied = (...events: SimEvent[]) => stepCaption(events, nameOf, { varied: true });
  const reader = () => createCaptionReader(() => true);

  test('cycles each repeated line only when it comes into view, starting with today’s words', () => {
    const read = reader();
    const line = varied(pickup)!;
    const words = [line.text, ...line.variety!.alternatives];
    expect(words.length).toBeGreaterThanOrEqual(4);
    expect(words[0]).toBe(captionFor(pickup, nameOf));
    expect(new Set(words).size).toBe(words.length);
    for (const expected of [...words, words[0]]) {
      expect(read(varied(pickup))).toBe(expected);
      expect(read(varied(pickup))).toBe(expected);
      expect(read(null)).toBeNull();
    }
    expect(reader()(line)).toBe(words[0]);
    for (const choice of [undefined, false]) {
      const today = stepCaption([pickup], nameOf, { varied: choice });
      expect(today).toEqual({ kind: 'moment', text: words[0] });
      expect(read(today)).toBe(words[0]);
    }
  });

  test('changes the phrase even when the next pickup is by a different subject or of another toy', () => {
    const read = reader();
    const other = { ...pickup, dog: 'b' };
    const ball = { ...pickup, toy: 'ball' } as const;
    expect(read(varied(stroke, pickup))).toBe(captionFor(stroke, nameOf));
    expect(read(varied(other, pickup))).toBe(captionFor(pickup, nameOf));
    expect(read(varied(other))).toBe(en.captionAlternatives.pickup(names.b, en.toyNouns.rope)[0]);
    expect(read(varied(ball))).toBe(en.captionAlternatives.pickup(names.a, en.toyNouns.ball)[1]);
    expect(read(varied(pickup, stroke))).toBe(en.captionAlternatives.petted.back(names.b)[0]);
    expect(read(varied(pickup))).toBe(en.captionAlternatives.pickup(names.a, en.toyNouns.rope)[2]);
    for (const event of [{ kind: 'water-served' }, { kind: 'no-room', toy: 'ball' }] as const) {
      expect(varied(stroke, event, pickup)).toEqual({ kind: 'answer', text: captionFor(event, nameOf) });
    }
  });

  test('uses every phrase for each subject and item even when the others take several turns', () => {
    const read = reader();
    const food = { kind: 'eat', dog: 'a', food: 'salmon' } as const;
    const forms = [en.captions.eat(names.a, 'salmon'), ...en.captionAlternatives.eat(names.a, 'salmon')];
    for (let round = 0; round < 3; round++) {
      const seen = new Set<string | null>();
      for (let i = 0; i < forms.length; i++) {
        seen.add(read(varied(food)));
        // A whole round of meals would otherwise bring the first phrase back each time.
        for (let j = 1; j < forms.length; j++) {
          read(varied({ ...food, dog: 'b', food: FOOD_IDS[j % FOOD_IDS.length] }));
        }
      }
      expect(seen).toEqual(new Set(forms));
    }
  });

  test('starts a fresh round with different words even when another subject has taken a turn', () => {
    const read = reader();
    const sip = (dog: string) => {
      const text = read(varied({ kind: 'drink', dog }));
      read(null);
      return text;
    };
    const count = 1 + en.captionAlternatives.drink(names.a).length;
    const first = Array.from({ length: count }, () => sip('a'));
    for (let i = 1; i < count; i++) sip('b');
    const second = Array.from({ length: count }, () => sip('a'));

    expect(second[0]).not.toBe(first.at(-1));
    expect(new Set(second)).toEqual(new Set(first));
  });

  test('opening Care keeps its turn through other choices and a reply about water', () => {
    const read = reader();
    const interest = { kind: 'habit', dog: 'a', habit: 'begging' } as const;
    const refill = { kind: 'water-served' } as const;
    const first = en.captions.habits.begging(names.a);
    const phrases = [first, ...en.captionAlternatives.begging(names.a)];
    for (const phrase of [...phrases, first]) {
      // A reply takes the line here. The next visible look still gets its turn.
      expect(read(varied(interest, refill))).toBe(en.captions.waterServed);
      expect(read(varied(interest))).toBe(phrase);
      expect(read(varied(interest))).toBe(phrase);
      expect(read(varied(stroke))).toContain(names.b);
    }
  });

  test('keeps the next glance phrase for a visible look, including a look-around like seed 307', () => {
    // At 268 s and 30 Hz, the gesture has its own gaze for the whole line.
    // Even a player target that starts later must not change words already shown.
    let looking = true;
    const read = createCaptionReader((id) => id === 'a' && looking);
    const line = varied({ kind: 'habit', dog: 'a', habit: 'begging' })!;
    expect(read(line)).toBe(line.text);
    read(null);
    looking = false;
    expect(read(line)).toBe(line.text);
    read(null);
    expect(read(line)).toBe(line.text);
    looking = true;
    expect(read(line)).toBe(line.text);
    read(null);
    expect(read(line)).toBe(en.captionAlternatives.begging(names.a)[0]);
    looking = false;
    expect(read(line)).toBe(en.captionAlternatives.begging(names.a)[0]);
  });

  test('keeps quiet moments and the four held habits independent of variety', () => {
    for (const habit of [...NEW_HABIT_LINES, ...LATER_HABIT_IDS]) {
      const event = { kind: 'habit', dog: 'a', habit } as const;
      expect(varied(event)).toBeNull();
      expect(stepCaption([event], nameOf, { newHabitLines: true, varied: true }))
        .toEqual(stepCaption([event], nameOf, { newHabitLines: true }));
    }
    expect(varied({ kind: 'petted', dog: 'a', region: 'paws' }, { kind: 'care', dog: 'a', what: 'meal' })).toBeNull();
  });
});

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
