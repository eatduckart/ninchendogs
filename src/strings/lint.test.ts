import { describe, expect, test } from 'vitest';
import { FOOD_IDS, TOY_IDS, WANT_IDS } from '../game/ids';
import { HABIT_IDS, LATER_HABIT_IDS, MOOD_IDS } from '../dogs/types';
import type { PetRegion, SimEvent } from '../sim/types';
import { captionFor, stepCaption } from './captions';
import { en, outfitLabel } from './en';
import { BANNED_WORDS, collectStrings, lintText, SAMPLE_NAME } from './lint';

/** Regions with a line of their own; a stroke on the back paws is quiet (its habit speaks). */
const REGIONS: readonly PetRegion[] = ['head', 'chin', 'back', 'belly'];

/** Every caption the game can produce, for the sample name. */
function everyCaption(): string[] {
  const dog = 'sample';
  const events: SimEvent[] = [
    { kind: 'greet', dog },
    { kind: 'drink', dog },
    { kind: 'water-served' },
    ...FOOD_IDS.map((food): SimEvent => ({ kind: 'eat', dog, food })),
    ...REGIONS.map((region): SimEvent => ({ kind: 'petted', dog, region })),
    ...TOY_IDS.flatMap((toy): SimEvent[] => [{ kind: 'pickup', dog, toy }, { kind: 'drop', dog, toy }, { kind: 'no-room', toy }]),
    ...HABIT_IDS.map((habit): SimEvent => ({ kind: 'habit', dog, habit })),
    { kind: 'petted', dog, region: 'paws' },
  ];
  // The newer habit lines that wait on the owner's read of the copy (gate G1) are linted too.
  return events.map((event) => captionFor(event, () => SAMPLE_NAME, { newHabitLines: true })).filter((line): line is string => line !== null);
}

describe('gentle copy', () => {
  test('every string in en.ts follows the gentle-copy rules', () => {
    const found = collectStrings(en);
    expect(found.length).toBeGreaterThan(60);
    const problems = found.flatMap(({ path, text }) => lintText(text).map((p) => `${path}: ${p.rule} ${p.detail}`));
    expect(problems).toEqual([]);
  });

  test('every caption follows the gentle-copy rules', () => {
    const lines = everyCaption();
    const habits = HABIT_IDS.length - LATER_HABIT_IDS.length;
    expect(lines.length).toBe(3 + FOOD_IDS.length + REGIONS.length + TOY_IDS.length * 3 + habits);
    const problems = lines.flatMap((line) => lintText(line).map((p) => `${line}: ${p.rule} ${p.detail}`));
    expect(problems).toEqual([]);
  });

  test('new phrases describe the current action without guessing a feeling or wish', () => {
    const guesses = /\b(?:would|will|wants?|needs?|hopes?|hoping|hopeful|feels?|thinks?|seems?|enjoys?|loves?|keen|expectantly)\b/i;
    const guessesFound = collectStrings(en.captionAlternatives).filter(({ text }) => guesses.test(text));
    expect(guessesFound.map(({ path }) => path)).toEqual([]);
  });

  test('new stroke phrases describe the touch even when the Pet key supplies no hand position', () => {
    const poses = collectStrings(en.captionAlternatives.petted).filter(({ text }) => /\b(?:leans?|tips?)\b/i.test(text));
    expect(poses.map(({ path }) => path)).toEqual([]);
  });

  test('new petting phrases name the touch before the body part, even at a pause', () => {
    const touches = collectStrings(en.captionAlternatives.petted);
    expect(touches.some(({ text }) => /\b(?:strokes?|scratch(?:es)?)\b/i.test(text))).toBe(false);
    for (const { text } of touches) {
      const touch = text.search(/\b(?:pat|rub|petting)\b/i);
      const region = text.search(/\b(?:head|chin|back|belly|tummy)\b/i);
      expect(touch).toBeGreaterThanOrEqual(0);
      if (region >= 0) expect(touch).toBeLessThan(region);
    }
  });

  test('new drinking phrases describe the sip even when already at the bowl', () => {
    for (const text of en.captionAlternatives.drink(SAMPLE_NAME)) {
      expect(text).toMatch(/\b(?:drink|sip)\b/i);
      expect(text).not.toMatch(/\b(?:stops?|walks?|comes?)\b/i);
    }
  });

  test('new toy phrases describe setting down a toy, including a fetch return', () => {
    const toys = TOY_IDS.flatMap((toy) => en.captionAlternatives.drop(SAMPLE_NAME, en.toyNouns[toy]));
    expect(toys.some((text) => /\blets? go\b|\bputs?\b.*\bdown\b/i.test(text))).toBe(false);
    for (const text of toys) expect(text).not.toMatch(/\b(?:aside|finds? a spot)\b/i);
  });

  test('new Care phrases keep the length of the look, head angle and mood open', () => {
    // Both the drawer and the food picker can prompt the look. What follows varies.
    for (const text of en.captionAlternatives.begging(SAMPLE_NAME)) {
      expect(text).toMatch(/\b(?:looks?|glances?)\b/i);
      expect(text).not.toMatch(/\b(?:quick(?:ly)?|brief(?:ly)?|moment|second)\b/i);
      expect(text).not.toMatch(/\b(?:up|upwards?|peeks?|shyly)\b/i);
      expect(text).not.toMatch(/\b(?:comes?|walks?|sits?|eats?|food|meal|snack|treat|bite|taste|nibble)\b/i);
    }
  });

  test('each variation keeps the subject and the right item in a short third-person line', () => {
    const dog = 'sample';
    const events: SimEvent[] = [
      { kind: 'drink', dog },
      { kind: 'habit', dog, habit: 'begging' },
      ...FOOD_IDS.map((food): SimEvent => ({ kind: 'eat', dog, food })),
      ...REGIONS.map((region): SimEvent => ({ kind: 'petted', dog, region })),
      ...TOY_IDS.flatMap((toy): SimEvent[] => [{ kind: 'pickup', dog, toy }, { kind: 'drop', dog, toy }]),
    ];
    const seen = new Set<string>();
    for (const event of events) {
      const line = stepCaption([event], () => SAMPLE_NAME, { varied: true })!;
      expect(line.text).toBe(captionFor(event, () => SAMPLE_NAME));
      expect(line.variety?.alternatives.length).toBeGreaterThanOrEqual(2);
      for (const text of [line.text, ...line.variety!.alternatives]) {
        expect(text).toMatch(new RegExp(`^${SAMPLE_NAME} [a-z][^.]*\\.$`));
        expect(text).not.toMatch(/\b(?:we|our|us|you|your|puts? down)\b|["“”]/i);
        expect(lintText(text)).toEqual([]);
        expect(text.length).toBeLessThanOrEqual(55);
        if (event.kind === 'eat') expect(text).toContain(en.foodNouns[event.food]);
        if (event.kind === 'pickup' || event.kind === 'drop') expect(text).toContain(en.toyNouns[event.toy]);
        expect(seen.has(text)).toBe(false);
        seen.add(text);
      }
    }
  });

  test('the focus-only Pet and Call buttons name the dog they are for, and nothing else', () => {
    expect(en.dogKeys.pet(SAMPLE_NAME)).toBe(`Pet ${SAMPLE_NAME}`);
    expect(en.dogKeys.call(SAMPLE_NAME)).toBe(`Call ${SAMPLE_NAME}`);
  });

  test('every want and mood has warm words for the screen-reader description, read about the dog in the third person', () => {
    const aboutTheDog = new RegExp(`^${SAMPLE_NAME} [a-z][^.]*\\.$`);
    for (const want of WANT_IDS) expect(en.wants[want](SAMPLE_NAME)).toMatch(aboutTheDog);
    for (const mood of MOOD_IDS) {
      expect(en.moods[mood]).toMatch(/^[a-z]/);
      expect(en.dogKeys.seems(SAMPLE_NAME, en.moods[mood])).toMatch(aboutTheDog);
      expect(lintText(en.dogKeys.seems(SAMPLE_NAME, en.moods[mood]))).toEqual([]);
    }
    expect(en.dogKeys.settled(SAMPLE_NAME)).toMatch(aboutTheDog);
  });

  test('wants stay the mildest wishes, never needs', () => {
    for (const want of WANT_IDS) {
      const text = en.wants[want](SAMPLE_NAME);
      expect(text).toMatch(/ (is ready|would love|could use) /);
      expect(text).not.toMatch(/\b(needs?|must|hungry|thirsty)\b/i);
    }
  });

  test('no line gives a dog a pronoun, so every dog pack reads alike', () => {
    const pronoun = /\b(he|him|his|himself|she|her|hers|herself)\b/i;
    expect(collectStrings(en).filter(({ text }) => pronoun.test(text))).toEqual([]);
  });

  test('the habit captions are warm third-person lines that begin with the dog and never scold', () => {
    const lines = Object.values(en.captions.habits).map((line) => line(SAMPLE_NAME));
    expect(lines.length).toBe(HABIT_IDS.length - LATER_HABIT_IDS.length);
    for (const text of lines) {
      expect(text).toMatch(new RegExp(`^${SAMPLE_NAME} [a-z].*\\.$`));
      expect(lintText(text)).toEqual([]);
      expect(text).not.toMatch(/\b(no|not allowed|stop|don't|growls?|bad|scared|runs away)\b/i);
    }
  });

  test('outfit labels never show a raw key', () => {
    for (const key of ['outfit.seasonal', 'outfit.none', 'outfit.everyday', 'outfit.halloween', 'outfit.christmas', 'outfit.winter']) {
      expect(outfitLabel(key)).not.toContain('outfit.');
    }
    expect(outfitLabel('outfit.some-future-key')).toBe(en.outfits.unnamed);
  });
});

describe('the rules themselves', () => {
  test('each listed word is caught, with its common endings', () => {
    for (const word of BANNED_WORDS) {
      expect(lintText(`The ${word} here.`).map((p) => p.rule), word).toContain('banned word');
    }
    for (const line of ['Nova missed the ball.', 'The rope is missing.', 'A painful moment.', 'Sadly, no.']) {
      expect(lintText(line).map((p) => p.rule), line).toContain('banned word');
    }
  });

  test('words that only contain a listed word pass', () => {
    for (const line of ['Close the sheet.', 'Fill the bowl.', 'Dismiss this card.', 'The paint is fresh.', 'Still here.']) {
      expect(lintText(line), line).toEqual([]);
    }
  });

  test('first person, capitals, exclamations and emoji are caught', () => {
    expect(lintText('I am ready.').map((p) => p.rule)).toContain('first person');
    expect(lintText("Where's my bowl.").map((p) => p.rule)).toContain('first person');
    expect(lintText('That is OK.').map((p) => p.rule)).toContain('all caps');
    expect(lintText('Hello there!').map((p) => p.rule)).toContain('exclamation');
    expect(lintText('A ball \u{1F3BE}').map((p) => p.rule)).toContain('emoji');
    expect(lintText('Tap Share, then Add to Home Screen on your iPhone.')).toEqual([]);
  });
});

describe('the privacy note', () => {
  test('guest play explains device storage, copies and the hold on online removal', () => {
    const text = en.settings.about.guestPrivacy.join(' ');
    expect(text).toContain('browser storage');
    expect(text).toContain('Voice never leaves this device');
    expect(text).toContain('analytics');
    expect(text).not.toMatch(/sign[ -]in|syncs|Google/i);
    expect(en.account.guest).toContain(en.settings.progress.save);
    expect(en.account.guestAccount).toContain('online copy');
    expect(en.account.guestAccount).toContain(en.settings.progress.save);
  });

  test('says sign-in is Google only and optional, what syncs, and how to delete, and no longer promises it later', () => {
    const text = en.settings.about.privacy.join(' ');
    expect(text).toContain('Google');
    expect(text).toMatch(/optional/);
    expect(text).toMatch(/Only game progress syncs/);
    expect(text).toMatch(/Voice never leaves this device/);
    expect(text).toMatch(/analytics/);
    expect(text).toMatch(/delete the online copy or the account/);
    expect(text).toContain(en.account.title);
    expect(text).not.toMatch(/arrives soon/);
  });

  test('every deletion confirmation says the progress on this device stays', () => {
    for (const body of [en.account.confirmCloud.body, en.account.confirmPreviewCloud.body, en.account.confirmAccount.body, en.account.reauth.body, en.account.finishDelete.body]) {
      expect(body).toContain('progress on this device stays');
    }
  });

  test('explains separate copies before either action that also removes preview progress', () => {
    for (const { body } of [en.account.confirmCloud, en.account.confirmAccount]) {
      expect(body).toContain('main game');
      expect(body).toContain('Save preview progress separately on a preview link.');
    }
  });

  test('distinguishes guest play from an account and explains how to keep a file', () => {
    expect(en.account.intro).toContain('guest progress');
    for (const body of [en.account.confirmAccount.body, en.account.finishDelete.body]) {
      expect(body).toContain(en.settings.progress.save);
      expect(body).toContain('guest play');
    }
    for (const notice of ['signed-out', 'account-deleted', 'cloud-deleted'] as const) {
      expect(en.account.notices[notice]).toContain('playing as a guest');
    }
  });

  test('the player-facing account copy says online copy, never cloud', () => {
    expect(collectStrings(en.account).filter(({ text }) => /cloud/i.test(text))).toEqual([]);
    expect(collectStrings(en.settings.about).filter(({ text }) => /cloud/i.test(text))).toEqual([]);
  });
});
