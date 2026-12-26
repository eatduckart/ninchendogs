import { describe, expect, it } from 'vitest';
import { MAX_DOGS, MAX_SEEN, canonicalJson, dogEntry, emptySave, isDogKey, isFutureSave, parseSave } from './schema';
import { SAVE_SCHEMA, WALLET_SCHEMA, type SaveV1 } from './types';

const valid = (): SaveV1 => ({
  schema: SAVE_SCHEMA,
  rev: 3,
  updatedAt: 2_000,
  createdAt: 1_000,
  device: 'device-a',
  build: 'abc1234',
  householdId: null,
  dogs: {
    'dog-b': { bond: 4, meals: 2, drinks: 1, pets: 1, plays: 0, outfit: 'seasonal', outfitChosenAt: 0 },
    'dog-a': { bond: 1, meals: 0, drinks: 0, pets: 1, plays: 0, outfit: 'sweater', outfitChosenAt: 1_500 },
  },
  pantry: { salmon: 2, kibble: 0 },
  seen: ['hint.pet', 'hint.feed'],
});

type Raw = Record<string, unknown>;
const raw = (): Raw => JSON.parse(JSON.stringify(valid())) as Raw;
const dogRaw = (r: Raw): Raw => (r.dogs as Record<string, Raw>)['dog-a'] as Raw;

describe('parseSave', () => {
  it('accepts a valid save and returns it in canonical form', () => {
    const parsed = parseSave(raw());
    expect(parsed).not.toBeNull();
    expect(Object.keys(parsed!.dogs)).toEqual(['dog-a', 'dog-b']);
    expect(Object.keys(parsed!.pantry)).toEqual(['kibble', 'salmon']);
    expect(parsed!.seen).toEqual(['hint.feed', 'hint.pet']);
    expect(canonicalJson(parsed!)).toBe(canonicalJson(valid()));
  });

  it('keeps progress for any dog id, so a new pack or a newer roster needs no save change', () => {
    const r = raw();
    (r.dogs as Raw)['dog-from-a-later-build'] = { bond: 9, meals: 9, drinks: 0, pets: 0, plays: 0, outfit: 'none', outfitChosenAt: 0 };
    expect(parseSave(r)?.dogs['dog-from-a-later-build']?.bond).toBe(9);
  });

  it('accepts null-prototype objects, as some storage layers return them', () => {
    const r = Object.assign(Object.create(null) as Raw, raw());
    expect(parseSave(r)).not.toBeNull();
  });

  it('accepts a household id', () => {
    expect(parseSave({ ...raw(), householdId: 'home-1' })?.householdId).toBe('home-1');
  });

  const malformed: readonly [string, () => unknown][] = [
    ['null', () => null],
    ['undefined', () => undefined],
    ['a string', () => JSON.stringify(valid())],
    ['an array', () => [raw()]],
    ['a date', () => new Date()],
    ['an object with a custom prototype', () => Object.assign(Object.create({ inherited: true }) as Raw, raw())],
    ['a missing key', () => { const r = raw(); delete r.seen; return r; }],
    ['an extra key', () => ({ ...raw(), wants: {} })],
    ['schema 2 without the wallet fields', () => ({ ...raw(), schema: 2 })],
    ['schema as text', () => ({ ...raw(), schema: '1' })],
    ['schema 0', () => ({ ...raw(), schema: 0 })],
    ['a negative rev', () => ({ ...raw(), rev: -1 })],
    ['a fractional rev', () => ({ ...raw(), rev: 1.5 })],
    ['a rev beyond safe integers', () => ({ ...raw(), rev: 2 ** 53 })],
    ['a NaN timestamp', () => ({ ...raw(), updatedAt: Number.NaN })],
    ['an infinite timestamp', () => ({ ...raw(), createdAt: Number.POSITIVE_INFINITY })],
    ['a timestamp as text', () => ({ ...raw(), createdAt: '1000' })],
    ['an empty device', () => ({ ...raw(), device: '' })],
    ['a device with spaces', () => ({ ...raw(), device: 'my device' })],
    ['an overlong device', () => ({ ...raw(), device: 'd'.repeat(65) })],
    ['a numeric device', () => ({ ...raw(), device: 7 })],
    ['a null build', () => ({ ...raw(), build: null })],
    ['a numeric household', () => ({ ...raw(), householdId: 5 })],
    ['an empty household', () => ({ ...raw(), householdId: '' })],
    ['dogs as an array', () => ({ ...raw(), dogs: [] })],
    ['dogs as null', () => ({ ...raw(), dogs: null })],
    ['a dog id with spaces', () => ({ ...raw(), dogs: { 'not a dog id': dogRaw(raw()) } })],
    ['an empty dog id', () => ({ ...raw(), dogs: { '': dogRaw(raw()) } })],
    ['a __proto__ dog id', () => ({ ...raw(), dogs: JSON.parse(`{"__proto__":${JSON.stringify(dogRaw(raw()))}}`) as Raw })],
    ['a dog entry missing a counter', () => { const r = raw(); delete dogRaw(r).plays; return r; }],
    ['a dog entry with an extra key', () => { const r = raw(); dogRaw(r).mood = 'happy'; return r; }],
    ['a negative bond', () => { const r = raw(); dogRaw(r).bond = -1; return r; }],
    ['a fractional counter', () => { const r = raw(); dogRaw(r).meals = 0.5; return r; }],
    ['an empty outfit', () => { const r = raw(); dogRaw(r).outfit = ''; return r; }],
    ['an outfit with spaces', () => { const r = raw(); dogRaw(r).outfit = 'red coat'; return r; }],
    ['a negative outfit stamp', () => { const r = raw(); dogRaw(r).outfitChosenAt = -1; return r; }],
    ['too many dogs', () => ({ ...raw(), dogs: Object.fromEntries(Array.from({ length: MAX_DOGS + 1 }, (_, i) => [`dog-${i}`, dogRaw(raw())])) })],
    ['an unknown food', () => ({ ...raw(), pantry: { cake: 1 } })],
    ['a negative pantry count', () => ({ ...raw(), pantry: { salmon: -1 } })],
    ['a fractional pantry count', () => ({ ...raw(), pantry: { salmon: 1.5 } })],
    ['pantry as an array', () => ({ ...raw(), pantry: [] })],
    ['seen as an object', () => ({ ...raw(), seen: {} })],
    ['a duplicate seen id', () => ({ ...raw(), seen: ['hint.pet', 'hint.pet'] })],
    ['a numeric seen id', () => ({ ...raw(), seen: [1] })],
    ['a seen id with spaces', () => ({ ...raw(), seen: ['hint pet'] })],
    ['too many seen ids', () => ({ ...raw(), seen: Array.from({ length: MAX_SEEN + 1 }, (_, i) => `hint.${i}`) })],
    // eslint-disable-next-line no-sparse-arrays
    ['a sparse seen list', () => ({ ...raw(), seen: [, 'hint.pet'] })],
  ];

  for (const [name, make] of malformed) {
    it(`rejects ${name}`, () => {
      expect(parseSave(make())).toBeNull();
    });
  }
});

describe('isFutureSave', () => {
  it('distinguishes a later schema from both complete and incomplete wallets', () => {
    const incomplete = { ...valid(), schema: WALLET_SCHEMA };
    const wallet = { ...incomplete, earned: 4, owned: {}, placement: null };
    expect(parseSave(incomplete)).toBeNull();
    expect(isFutureSave(incomplete)).toBe(false);
    expect(parseSave(wallet)).toEqual({ ...wallet, seen: ['hint.feed', 'hint.pet'] });
    expect(isFutureSave(wallet)).toBe(false);
    const later = { ...wallet, placement: { chosenAt: 8, placed: [], colour: 'blue' } };
    expect(parseSave(later)).toBeNull();
    expect(isFutureSave(later)).toBe(true);
    expect(isFutureSave({ schema: WALLET_SCHEMA + 1 })).toBe(true);
    expect(isFutureSave({ schema: SAVE_SCHEMA })).toBe(false);
    expect(isFutureSave({ schema: 2.5 })).toBe(false);
    expect(isFutureSave({ schema: '2' })).toBe(false);
    expect(isFutureSave('garbage')).toBe(false);
    expect(isFutureSave(null)).toBe(false);
  });
});

describe('emptySave', () => {
  it('produces a save that parses back unchanged', () => {
    const save = emptySave('device-a', 'abc1234', 1_234.9);
    expect(save.rev).toBe(0);
    expect(save.createdAt).toBe(1_234);
    expect(save.updatedAt).toBe(1_234);
    expect(canonicalJson(parseSave(save)!)).toBe(canonicalJson(save));
  });

  it('stays valid with odd labels and a broken clock', () => {
    const save = emptySave('', 'has spaces', Number.NaN);
    expect(save.device).toBe('unknown');
    expect(save.build).toBe('unknown');
    expect(save.createdAt).toBe(0);
    expect(parseSave(save)).not.toBeNull();
  });
});

describe('canonicalJson', () => {
  it('ignores key order and the order of seen ids', () => {
    const a = valid();
    const b: SaveV1 = {
      seen: [...a.seen].reverse(), pantry: { kibble: 0, salmon: 2 }, dogs: { 'dog-a': a.dogs['dog-a']!, 'dog-b': a.dogs['dog-b']! },
      householdId: null, build: a.build, device: a.device, createdAt: a.createdAt, updatedAt: a.updatedAt, rev: a.rev, schema: SAVE_SCHEMA,
    };
    expect(canonicalJson(b)).toBe(canonicalJson(a));
  });

  it('tells different saves apart', () => {
    expect(canonicalJson({ ...valid(), rev: 4 })).not.toBe(canonicalJson(valid()));
    expect(canonicalJson({ ...valid(), seen: ['hint.pet'] })).not.toBe(canonicalJson(valid()));
  });
});

describe('dogEntry and isDogKey', () => {
  it('reads only a dog’s own entry, never an inherited property', () => {
    expect(dogEntry(valid().dogs, 'constructor')).toBeUndefined();
    expect(dogEntry(valid().dogs, 'dog-a')?.bond).toBe(1);
  });

  it('accepts pack-style ids and refuses ones that could not be stored safely', () => {
    expect(['dog-a', 'dog_b', 'Dog3', 'a'].every(isDogKey)).toBe(true);
    expect(['', '__proto__', '-dog', 'two words', 'd'.repeat(65), 7].some(isDogKey)).toBe(false);
  });
});
