import { describe, expect, it } from 'vitest';
import { HOME, type HomeLayout } from '../scenes/home/layout';
import { ITEM_IDS as sharedIds } from './ids';
import { ITEM_IDS, MAX_PLACED, isArrangement, isItemId, type Arrangement } from './items';

const box = { piece: 'linen-box', copy: 2, cell: { x: -2, z: 1 }, turns: 3 } as const;
const rug = { piece: 'rug', copy: 1, cell: { x: 0, z: 0 }, turns: 0 } as const;

describe('the shared list of placed pieces', () => {
  it('keeps the authored home and existing layout fixtures valid as they are', () => {
    const plan: HomeLayout = HOME;
    expect(plan.placed).toBeUndefined();
    const placed: Arrangement = [box, rug];
    const other: HomeLayout = { ...plan, placed };
    expect(other.placed).toBe(placed);
    expect(isArrangement(JSON.parse(JSON.stringify(placed)))).toBe(true);
    expect(isArrangement([])).toBe(true);
  });

  it('keeps shop copies distinct from the original furniture', () => {
    expect(ITEM_IDS).toBe(sharedIds);
    expect(new Set(ITEM_IDS).size).toBe(5);
    for (const piece of ITEM_IDS) {
      expect(isItemId(piece)).toBe(true);
      expect(isArrangement([{ ...box, piece, copy: 99 }])).toBe(true);
    }
    for (const piece of ['rug', 'toy-basket', 'bed-1', 'bed-2']) {
      expect(isItemId(piece)).toBe(false);
      expect(isArrangement([{ ...rug, piece }])).toBe(true);
      expect(isArrangement([{ ...rug, piece, copy: 2 }])).toBe(false);
    }
    for (const piece of ['sofa', 'water-bowl', 'food-bowl', 'sunbeam', 'window', 'toString', '__proto__', '', null]) {
      expect(isItemId(piece)).toBe(false);
      expect(isArrangement([{ ...rug, piece }])).toBe(false);
    }
  });

  it('keeps one cell per copy and accepts only plain grid coordinates and quarter turns', () => {
    const row = Array.from({ length: MAX_PLACED }, (_, i) => ({ ...box, copy: i + 1, cell: { x: i, z: 0 } }));
    expect(MAX_PLACED).toBe(12);
    expect(isArrangement(row)).toBe(true);
    expect(isArrangement([...row, rug])).toBe(false);
    expect(isArrangement([box, { ...box, cell: { x: 0, z: 0 } }])).toBe(false);
    for (const value of [
      null, {}, [null], [undefined], Array(1), [{ ...box, cell: null }], [{ ...box, cell: { x: -1 } }],
      [Object.create(box)], [{ ...box, price: 0 }], [{ ...box, cell: { x: 0, z: 0, label: 'extra' } }],
    ]) {
      expect(isArrangement(value)).toBe(false);
    }
    for (const n of [NaN, Infinity, 0.25, Number.MAX_SAFE_INTEGER + 1, '0']) {
      expect(isArrangement([{ ...box, cell: { x: n, z: 0 } }])).toBe(false);
      expect(isArrangement([{ ...box, cell: { x: 0, z: n } }])).toBe(false);
    }
    for (const copy of [0, -1, 1.5, 100, '1']) expect(isArrangement([{ ...box, copy }])).toBe(false);
    for (const turns of [-1, 0.25, 4, '0']) expect(isArrangement([{ ...box, turns }])).toBe(false);
  });
});
