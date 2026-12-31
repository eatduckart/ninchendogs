import { describe, expect, it } from 'vitest';
import type { SimEvent } from '../sim/types';
import { MAX_OWNED, type Arrangement } from '../game/items';
import { addPiece, applyEvents, arrangeRoom, chooseOutfit, earn, markSeen, outfitChoice, roomStamp } from './apply';
import { COUNTER_KEYS, randomEvents, randomSave, seeded, upTo } from './fixtures';
import { mergeSaves } from './merge';
import { canonicalJson, dogEntry, emptySave, parseSave } from './schema';
import type { Save } from './types';
import { withWallet } from './wallet';

const start = (): Save => emptySave('device-a', 'build-1', 1_000);
const care = (dog: string, what: 'meal' | 'drink' | 'pet' | 'play'): SimEvent => ({ kind: 'care', dog, what });

describe('earning from completed player actions', () => {
  it('adds to the one home tally and keeps every other field', () => {
    const fresh = start();
    expect(earn(fresh, [], 2_000)).toBe(fresh);
    const first = earn(fresh, ['meal', 'drink', 'pet', 'play'], 2_000);
    expect(first).toEqual({ ...withWallet(fresh), earned: 4, updatedAt: 2_000 });
    expect(parseSave(first)).toEqual(first);
    expect(fresh.schema).toBe(1);
    expect(earn(first, ['play'], 1_000)).toEqual({ ...first, earned: 5 });
  });

  it('never lowers earnings, spends or changes a placement, including at the counter limit', () => {
    const random = seeded(117);
    for (let i = 0; i < 240; i++) {
      const saved = {
        ...withWallet(randomSave(random)),
        earned: i % 2 ? Number.MAX_SAFE_INTEGER - i % 5 : upTo(random, 30_000),
        owned: { 'linen-box': { count: 2, paid: 7 } },
        placement: { chosenAt: 12, placed: [] },
      };
      const next = earn(saved, ['pet', 'drink', 'meal'], 0);
      expect(next).toEqual({ ...saved, earned: Math.min(Number.MAX_SAFE_INTEGER, saved.earned + 3) });
      expect(parseSave(next)).not.toBeNull();
      if (saved.earned === Number.MAX_SAFE_INTEGER) expect(next).toBe(saved);
    }
  });
});

describe('arranging the room', () => {
  const box = { piece: 'linen-box', copy: 1, cell: { x: 4, z: 3 }, turns: 0 } as const;
  const second = { ...box, copy: 2, cell: { x: -4, z: 3 } };
  const owner = { ...withWallet(start()), earned: 9, owned: { 'linen-box': { count: 2, paid: 8 } } };

  it('keeps the whole list as one choice and leaves everything owned and earned as it was', () => {
    const one = arrangeRoom(owner, [box], roomStamp(owner, 2_000));
    expect(one).toEqual({ ...owner, placement: { chosenAt: 2_000, placed: [box] }, updatedAt: 2_000 });
    expect(parseSave(one)).toEqual(one);
    const away = arrangeRoom(one, [], roomStamp(one, 3_000));
    expect(away).toEqual({ ...owner, placement: { chosenAt: 3_000, placed: [] }, updatedAt: 3_000 });
    // An earlier copy joined later never brings the piece back out.
    for (const joined of [mergeSaves(one, away), mergeSaves(away, one)]) expect(joined).toEqual(away);
  });

  it('stamps after the choice before it, even when the clock went back', () => {
    const one = arrangeRoom(owner, [box], roomStamp(owner, 5_000));
    expect(roomStamp(one, 1)).toBe(5_001);
    expect(arrangeRoom(one, [second], roomStamp(one, 1))).toMatchObject({ placement: { chosenAt: 5_001, placed: [second] } });
  });

  it('lets a later choice from another tab stand when this one runs again over it', () => {
    const mine = roomStamp(owner, 2_000);
    const theirs = arrangeRoom(owner, [second], roomStamp(owner, 2_500));
    expect(arrangeRoom(theirs, [box], mine)).toBe(theirs);
    expect(arrangeRoom(arrangeRoom(owner, [second], 1_500), [box], mine)).toMatchObject({ placement: { chosenAt: mine, placed: [box] } });
  });

  it('returns the very same save for the same room, a piece it does not own or a list that is not one', () => {
    expect(arrangeRoom(owner, [], 2_000)).toBe(owner);
    const one = arrangeRoom(owner, [box], 2_000);
    expect(arrangeRoom(one, [{ ...box }], 3_000)).toBe(one);
    const guest = start();
    expect(arrangeRoom(guest, [box], 2_000)).toBe(guest);
    expect(arrangeRoom(owner, [{ ...box, copy: 3 }], 2_000)).toBe(owner);
    expect(arrangeRoom(owner, [box, box], 2_000)).toBe(owner);
    expect(arrangeRoom(owner, [{ ...box, turns: 5 }] as unknown as Arrangement, 2_000)).toBe(owner);
  });
});

describe('one accepted piece', () => {
  it('adds one copy and its payment to whatever record it is given', () => {
    const fresh = start();
    const first = addPiece(fresh, 'linen-box', 4, 2_000);
    expect(first).toEqual({ ...withWallet(fresh), owned: { 'linen-box': { count: 1, paid: 4 } }, updatedAt: 2_000 });
    expect(parseSave(first)).toEqual(first);
    expect(fresh.schema).toBe(1);
    const owned = { 'linen-box': { count: 6, paid: 17 }, 'later-piece': { count: 2, paid: 9 } };
    const held = { ...first, earned: 40, owned, placement: { chosenAt: 12, placed: [] } };
    expect(addPiece(held, 'linen-box', 4, 1_000)).toEqual({
      ...held, owned: { ...owned, 'linen-box': { count: 7, paid: 21 } },
    });
  });

  it('returns the very same record at the limit, with no payment', () => {
    const full = { ...withWallet(start()), owned: { 'book-stack': { count: MAX_OWNED, paid: 297 } } };
    expect(addPiece(full, 'book-stack', 3, 2_000)).toBe(full);
    const room = { ...full, owned: { 'book-stack': { count: MAX_OWNED - 1, paid: 294 } } };
    expect(addPiece(room, 'book-stack', 3, 1_000)).toEqual(full);
  });
});

describe('applyEvents', () => {
  it('never decreases anything and always yields a valid save', () => {
    const r = seeded(11);
    for (let round = 0; round < 400; round++) {
      const before = randomSave(r);
      const after = applyEvents(before, randomEvents(r, upTo(r, 12)), upTo(r, 10));
      expect(parseSave(after)).not.toBeNull();
      expect(after.rev).toBe(before.rev);
      expect(after.createdAt).toBe(before.createdAt);
      expect(after.updatedAt).toBeGreaterThanOrEqual(before.updatedAt);
      expect(after.seen).toEqual(before.seen);
      expect(after.pantry).toEqual(before.pantry);
      for (const id of Object.keys(before.dogs)) {
        const was = dogEntry(before.dogs, id)!;
        const now = dogEntry(after.dogs, id)!;
        for (const key of COUNTER_KEYS) expect(now[key]).toBeGreaterThanOrEqual(was[key]);
        expect([now.outfit, now.outfitChosenAt]).toEqual([was.outfit, was.outfitChosenAt]);
      }
    }
  });

  it('counts each care moment and deepens the bond by one step, the same for every dog', () => {
    const save = applyEvents(start(), [care('dog-a', 'meal'), care('dog-a', 'pet'), care('dog-b', 'drink'), care('dog-b', 'play')], 2_000);
    expect(save.dogs['dog-a']).toMatchObject({ meals: 1, pets: 1, drinks: 0, plays: 0, bond: 2 });
    expect(save.dogs['dog-b']).toMatchObject({ meals: 0, pets: 0, drinks: 1, plays: 1, bond: 2 });
    expect(save.updatedAt).toBe(2_000);
  });

  it('creates a dog’s entry on its first care, with no outfit chosen yet', () => {
    const save = applyEvents(start(), [care('dog-new', 'pet')], 2_000);
    expect(save.dogs['dog-new']).toEqual({ bond: 1, meals: 0, drinks: 0, pets: 1, plays: 0, outfit: 'seasonal', outfitChosenAt: 0 });
  });

  it('ignores events that are not completed care, and ids a save cannot hold', () => {
    const before = start();
    const events: SimEvent[] = [
      { kind: 'eat', dog: 'dog-a', food: 'kibble' },
      { kind: 'cue', dog: 'dog-a', cue: 'snuffle' },
      { kind: 'petted', dog: 'dog-a', region: 'back' },
      { kind: 'greet', dog: 'dog-a' },
      care('not a dog id', 'meal'),
      care('__proto__', 'meal'),
    ];
    expect(applyEvents(before, events, 5_000)).toBe(before);
  });

  it('treats an inherited property name as an ordinary dog id', () => {
    const save = applyEvents(start(), [care('constructor', 'meal')], 2_000);
    expect(dogEntry(save.dogs, 'constructor')?.meals).toBe(1);
    expect(parseSave(save)).not.toBeNull();
  });

  it('never moves updatedAt back when the clock does', () => {
    const save = applyEvents({ ...start(), updatedAt: 9_000 }, [care('dog-a', 'meal')], 10);
    expect(save.updatedAt).toBe(9_000);
  });
});

describe('markSeen', () => {
  it('remembers an id once, keeping the list sorted', () => {
    const once = markSeen(markSeen(start(), 'hint.pet'), 'hint.feed');
    expect(once.seen).toEqual(['hint.feed', 'hint.pet']);
    expect(markSeen(once, 'hint.pet')).toBe(once);
  });

  it('ignores ids that a save cannot hold', () => {
    const save = start();
    expect(markSeen(save, 'not an id')).toBe(save);
    expect(markSeen(save, '')).toBe(save);
  });
});

describe('chooseOutfit and outfitChoice', () => {
  it('uses the pack default until the player chooses', () => {
    const save = applyEvents(start(), [care('dog-a', 'pet')], 2_000);
    expect(outfitChoice(save, 'dog-a', 'seasonal')).toBe('seasonal');
    expect(outfitChoice(save, 'dog-unknown', 'none')).toBe('none');
    const chosen = chooseOutfit(save, 'dog-a', 'none', 3_000);
    expect(outfitChoice(chosen, 'dog-a', 'seasonal')).toBe('none');
    expect(chosen.dogs['dog-a']?.outfitChosenAt).toBe(3_000);
  });

  it('records an explicit choice of the default too, since a manual choice wins', () => {
    const chosen = chooseOutfit(start(), 'dog-a', 'seasonal', 3_000);
    expect(chosen.dogs['dog-a']?.outfitChosenAt).toBe(3_000);
  });

  it('stamps a new choice later than the last one even when the clock went back', () => {
    const first = chooseOutfit(start(), 'dog-a', 'sweater', 5_000);
    const second = chooseOutfit(first, 'dog-a', 'none', 1_000);
    expect(second.dogs['dog-a']?.outfitChosenAt).toBe(5_001);
    expect(second.dogs['dog-a']?.outfit).toBe('none');
  });

  it('keeps counters when the outfit changes', () => {
    const fed = applyEvents(start(), [care('dog-a', 'meal')], 2_000);
    expect(chooseOutfit(fed, 'dog-a', 'none', 3_000).dogs['dog-a']).toMatchObject({ meals: 1, bond: 1 });
  });

  it('returns the same save for a repeated choice or an id it cannot hold', () => {
    const chosen = chooseOutfit(start(), 'dog-a', 'none', 3_000);
    expect(chooseOutfit(chosen, 'dog-a', 'none', 4_000)).toBe(chosen);
    expect(chooseOutfit(chosen, 'not a dog id', 'none', 4_000)).toBe(chosen);
    expect(chooseOutfit(chosen, 'dog-a', 'two words', 4_000)).toBe(chosen);
    expect(canonicalJson(parseSave(chosen)!)).toBe(canonicalJson(chosen));
  });
});
