import { describe, expect, it } from 'vitest';
import { replayChanges } from './db';
import { exportText, parseExportText } from './exportFile';
import { pick, randomSave, seeded, upTo, type Rand } from './fixtures';
import { joinChange, mergeSaves, sameProgress } from './merge';
import { canonicalJson, emptySave, hasProgress, isFutureSave, parseSave } from './schema';
import { reconcileCloud } from './sync';
import type { OwnedItem, Save, SaveV2 } from './types';
import { spendable, WELCOME, withWallet } from './wallet';
import original from './schema1.fixture.json';

const first = { piece: 'linen-box', copy: 1, turns: 0, cell: { x: -4, z: 3 } } as const;
const other = { piece: 'book-stack', copy: 1, turns: 3, cell: { x: 4, z: 3 } } as const;
const bare = emptySave('device-a', 'build-1', 100);
const wallet = (patch: Partial<SaveV2> = {}): SaveV2 => ({
  ...bare, schema: 2, earned: 8,
  owned: { 'linen-box': { count: 2, paid: 8 }, 'book-stack': { count: 1, paid: 3 } },
  placement: { chosenAt: 104, placed: [first, other] }, ...patch,
});
const many = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`item-${i}`, { count: 99, paid: i }]));

describe('two readable save shapes', () => {
  it('carries every field into the second shape with an empty wallet before the first credit', () => {
    const v1 = parseSave(original)!;
    const opened = withWallet(v1);
    expect(opened).toEqual({ ...original, schema: 2, earned: 0, owned: {}, placement: null });
    expect(parseSave(opened)).toEqual(opened);
    expect(v1).toEqual(original);
    expect(JSON.parse(exportText(opened, 300)).save).toEqual(original);
  });

  it('keeps every field of the original copy through import, export and a first wallet entry', () => {
    const v1 = parseSave(original)!;
    expect(v1).toEqual(original);
    const file = exportText(v1, 300);
    expect(JSON.parse(file)).toMatchObject({ schema: 1, save: original });
    expect(parseExportText(file)).toEqual(original);
    const v2 = { ...withWallet(v1), earned: 2 };
    expect(v2).toEqual({ ...original, schema: 2, earned: 2, owned: {}, placement: null });
    expect(parseSave(v2)).toEqual(v2);
    expect(mergeSaves(v1, v2)).toEqual(v2);
    expect(parseExportText(exportText(v2, 400))).toEqual(v2);
  });

  it('leaves no wallet footprint before the first tally, purchase or arrangement choice', () => {
    expect(hasProgress(withWallet(bare))).toBe(false);
    expect(hasProgress(wallet({ earned: 0, owned: {}, placement: { chosenAt: 4, placed: [] } }))).toBe(true);
    expect(hasProgress({ ...withWallet(bare), earned: 1 })).toBe(true);
    expect(hasProgress({ ...withWallet(bare), owned: many(1) })).toBe(true);
    expect(sameProgress(bare, withWallet(bare))).toBe(true);
    expect(JSON.parse(exportText(withWallet(bare), 500)).save).toEqual(bare);
    expect(JSON.parse(exportText(withWallet(bare), 500)).schema).toBe(1);
    expect(isFutureSave({ schema: 2 })).toBe(false);
    expect(isFutureSave({ schema: 3 })).toBe(true);
  });

  it('leaves a whole later arrangement to its writer, even at the same schema number', () => {
    const own = { ...wallet().owned, 'later-piece': { count: 2, paid: 10 } };
    const newer = { ...other, piece: 'later-piece', copy: 2 };
    const record = wallet({ owned: own });
    expect(isFutureSave(record)).toBe(false);
    for (const placement of [
      { chosenAt: 4, placed: [first, newer, { ...newer, copy: 1 }] },
      { chosenAt: 4, placed: [], floor: 2 },
      { chosenAt: 4, placed: [{ ...other, pattern: 'plain' }] },
      { chosenAt: 4, placed: [{ ...first, cell: { ...first.cell, level: 0 } }] },
    ]) {
      const raw = { ...record, placement };
      expect(parseSave(raw)).toBeNull();
      expect(isFutureSave(raw)).toBe(true);
      expect(reconcileCloud(bare, raw, { device: 'device-a', build: 'build-1' }, 5)).toEqual({ kind: 'newer' });
      expect(isFutureSave({ ...raw, earned: -1 })).toBe(false);
      expect(isFutureSave({ ...raw, pantry: { kibble: 0.5 } })).toBe(false);
      expect(isFutureSave({ ...raw, extra: true })).toBe(false);
    }
  });

  const owned = { ...wallet().owned, 'later-piece': { count: 12, paid: 3 }, sofa: { count: 1, paid: 1 } };

  it.each(['elsewhere', 'constructor'])('keeps a later original %s only at copy one', (piece) => {
    expect(Object.hasOwn(owned, piece)).toBe(false);
    const record = (copy: number) => ({
      ...wallet({ owned }), placement: { chosenAt: 4, placed: [{ ...first, piece, copy }], floor: 2 },
    });
    expect(parseSave(record(1))).toBeNull();
    expect(isFutureSave(record(1))).toBe(true);
    expect(reconcileCloud(bare, record(1), { device: 'device-a', build: 'build-1' }, 5)).toEqual({ kind: 'newer' });
    expect(parseSave(record(2))).toBeNull();
    expect(isFutureSave(record(2))).toBe(false);
  });

  it('still sets aside unreadable counts, repeats and incomplete placements', () => {
    const next = { ...first, piece: 'later-piece' };
    for (const placed of [
      [next, next], [next, first, first], [next, { ...first, copy: 3 }], [{ ...next, copy: 0 }],
      [{ ...next, copy: 13 }], [{ ...next, copy: 1.5 }], [{ ...next, turns: 4 }], [{ ...next, piece: 'sofa' }],
      [{ ...next, piece: 'not owned' }],
      [{ ...next, cell: { x: 1 } }], [{ ...next, cell: { ...next.cell, x: 1.5 } }], [{ ...next, cell: null }],
      [next, { ...first, piece: 'rug', copy: 2 }], [first, ...Array.from({ length: 12 }, (_, i) => ({ ...next, copy: i + 1 }))],
    ]) {
      const raw = { ...wallet({ owned }), placement: { chosenAt: 4, placed, floor: 2 } };
      expect(parseSave(raw)).toBeNull();
      expect(isFutureSave(raw)).toBe(false);
    }
    expect(isFutureSave({ ...wallet({ owned }), placement: { chosenAt: -1, placed: [next] } })).toBe(false);
    expect(isFutureSave({ ...wallet({ owned }), placement: { placed: [next], floor: 2 } })).toBe(false);
  });

  it('checks the envelope as well as its contents', () => {
    for (const save of [bare, wallet()]) {
      const file = JSON.parse(exportText(save, 500));
      expect(file.schema).toBe(save.schema);
      expect(parseExportText(JSON.stringify(file))).toEqual(save);
      expect(parseExportText(JSON.stringify({ ...file, schema: save.schema === 1 ? 2 : 1 }))).toBeNull();
      expect(parseExportText(JSON.stringify({ ...file, save: { ...save, balance: 3 } }))).toBeNull();
    }
  });

  it('keeps 128 distinct ids with up to 99 copies, including ids outside the current catalogue', () => {
    const full = wallet({ owned: many(128), placement: null });
    expect(parseSave(full)).toEqual(full);
    expect(parseSave({ ...full, owned: many(129) })).toBeNull();
    const odd = wallet({ owned: { constructor: { count: 1, paid: 0 } }, placement: null });
    expect(parseSave(odd)).toEqual(odd);
    expect(mergeSaves(bare, odd)).toEqual(odd);
  });

  it('checks whole counts, totals, stamps and exact placement fields before accepting any progress', () => {
    const tooHigh = Number.MAX_SAFE_INTEGER + 1;
    const ok = wallet();
    for (const v of [-1, 0.5, '1', NaN, Infinity, tooHigh, null, undefined]) {
      expect(parseSave({ ...ok, earned: v })).toBeNull();
      expect(parseSave({ ...ok, owned: { item: { count: 1, paid: v } }, placement: null })).toBeNull();
      expect(parseSave({ ...ok, owned: { item: { count: v, paid: 0 } }, placement: null })).toBeNull();
      expect(parseSave({ ...ok, placement: { chosenAt: v, placed: [] } })).toBeNull();
    }
    for (const owned of [[], null, 1, { item: {} }, { item: { count: 0, paid: 2 } }, { item: { count: 100, paid: 2 } },
      { item: { count: 1, paid: 1, price: 1 } }, { 'not an id': { count: 1, paid: 2 } }, { ['__proto__']: { count: 1, paid: 2 } }]) {
      expect(parseSave({ ...ok, owned, placement: null })).toBeNull();
    }
    for (const placement of [[], { chosenAt: 1 }, { chosenAt: 1, placed: [], extra: 1 },
      { chosenAt: 1, placed: [first, first] }, { chosenAt: 1, placed: [{ ...first, turns: 4 }] },
      { chosenAt: 1, placed: [{ ...first, copy: 3 }] }]) {
      expect(parseSave({ ...ok, placement })).toBeNull();
    }
    for (const key of ['owned', 'earned', 'placement']) {
      const partial = Object.fromEntries(Object.entries(ok).filter(([id]) => key !== id));
      expect(parseSave(partial)).toBeNull();
    }
  });
});


function nextRecord(r: Rand): Save {
  const base = randomSave(r);
  if (r() < 0.3) return base;
  const owned: Record<string, OwnedItem> = {};
  for (const id of ['linen-box', 'book-stack', 'constructor', 'new-item']) {
    if (r() < 0.8) owned[id] = { count: 1 + upTo(r, 98), paid: upTo(r, 90) };
  }
  const available = [first, other].filter(({ piece }) => Object.hasOwn(owned, piece));
  return {
    ...withWallet(base), earned: upTo(r, 90), owned,
    placement: r() < 0.3 ? null : { chosenAt: upTo(r, 2), placed: pick(r, [[], available, [...available].reverse()]) },
  };
}

function retains(joined: Save, original: Save): boolean {
  const before = withWallet(original);
  const after = withWallet(joined);
  return after.earned >= before.earned && Object.entries(before.owned).every(([id, entry]) => {
    const copy = after.owned[id];
    return copy && copy.count >= entry.count && copy.paid >= entry.paid;
  }) && (after.placement?.chosenAt ?? -1) >= (before.placement?.chosenAt ?? -1);
}

describe('joining the two shapes', () => {
  it('chooses one whole arrangement even for equal stamps and respects a later empty choice', () => {
    const a = wallet({ placement: { chosenAt: 40, placed: [first] } });
    const b = wallet({ placement: { chosenAt: 40, placed: [other] } });
    const c = wallet({ placement: { chosenAt: 41, placed: [] } });
    const ab = withWallet(mergeSaves(a, b));
    expect([a.placement, b.placement]).toContainEqual(ab.placement);
    expect(mergeSaves(b, a)).toEqual(ab);
    expect(mergeSaves(ab, c)).toEqual(c);
    expect(mergeSaves(c, wallet({ placement: null }))).toEqual(c);
    expect(sameProgress(a, b)).toBe(false);
    expect(sameProgress(a, { ...a, rev: 999, updatedAt: 1000 })).toBe(true);
  });

  it('keeps the larger tally, number of copies and amount paid independently', () => {
    const a = wallet({ owned: { 'linen-box': { count: 2, paid: 3 } }, placement: null });
    const b = wallet({ earned: 6, owned: { 'linen-box': { count: 1, paid: 5 }, extra: { count: 3, paid: 7 } }, placement: null });
    const joined = wallet({ owned: { 'linen-box': { count: 2, paid: 5 }, extra: { count: 3, paid: 7 } }, placement: null });
    expect(mergeSaves(a, b)).toEqual(joined);
    expect(joinChange(b, () => a)).toEqual(joined);
    expect(replayChanges(a, [() => b, () => bare, () => b], a)).toEqual(joined);
    expect(sameProgress(a, joined)).toBe(false);
    expect(sameProgress(a, { ...a, earned: 9 })).toBe(false);
  });

  it('keeps the join laws and all cumulative amounts through mixed records and repeated imports', () => {
    const r = seeded(330091);
    for (let i = 0; i < 500; i++) {
      const a = nextRecord(r);
      const b = nextRecord(r);
      const c = nextRecord(r);
      const ab = mergeSaves(a, b);
      const abc = mergeSaves(ab, c);
      expect(canonicalJson(mergeSaves(a, a))).toBe(canonicalJson(a));
      expect(canonicalJson(ab)).toBe(canonicalJson(mergeSaves(b, a)));
      expect(canonicalJson(abc)).toBe(canonicalJson(mergeSaves(a, mergeSaves(b, c))));
      expect([a, b, c].every((source) => retains(abc, source))).toBe(true);
      expect(joinChange(a, () => b)).toEqual(ab);
      expect(replayChanges(c, [() => b, () => b], a)).toEqual(abc);
      expect(parseSave(abc)).toEqual(abc);
    }
  });

  it('does not trim either record when the union needs more space', () => {
    const full = wallet({ owned: many(128), placement: null });
    const extra = wallet({ owned: { extra: { count: 1, paid: 0 } }, placement: null });
    expect(Object.keys(withWallet(mergeSaves(full, extra)).owned)).toHaveLength(129);
    expect(joinChange(full, () => extra)).toBeNull();
    expect(replayChanges(extra, [], full)).toBeNull();
    expect(() => reconcileCloud(full, extra, bare, 999)).toThrow(/joined save/);
  });

  it('derives one non-negative amount with exact arithmetic at the integer boundary', () => {
    expect(spendable(bare)).toBe(WELCOME);
    expect(spendable(wallet())).toBe(Math.max(0, WELCOME + 8 - 11));
    const max = Number.MAX_SAFE_INTEGER;
    expect(spendable(wallet({ earned: max, placement: null, owned: { item: { paid: max, count: 2 } } }))).toBe(WELCOME);
    expect(spendable(wallet({ earned: max, placement: null, owned: {} }))).toBe(max);
    expect(spendable(wallet({ placement: null, owned: { item: { paid: max, count: 1 } } }))).toBe(0);
  });

  it('uses the oldest compatible shape on first sync and honours an existing second-shape document', () => {
    const local = { ...bare, seen: ['hint.pet'] };
    expect(reconcileCloud(withWallet(local), undefined, bare, 600)).toMatchObject({ kind: 'joined', write: { schema: 1 } });
    expect(reconcileCloud(local, withWallet(bare), bare, 600)).toMatchObject({ kind: 'joined', write: { schema: 2 } });
    expect(reconcileCloud(bare, wallet(), bare, 600)).toMatchObject({ kind: 'joined', write: null, merged: wallet() });
    expect(reconcileCloud(wallet(), bare, bare, 600)).toMatchObject({ kind: 'joined', write: { schema: 2, earned: 8 } });
    expect(reconcileCloud(local, { schema: 3 }, bare, 600)).toEqual({ kind: 'newer' });
  });
});
