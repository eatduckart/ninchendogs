import { describe, expect, it } from 'vitest';
import { ITEM_IDS, SPOT_IDS, isItemId, type ItemId } from './ids';

describe('room item ids', () => {
  it('keeps the first five in order and distinct from named places', () => {
    const first: readonly ItemId[] = ['linen-box', 'book-stack', 'low-shelf', 'striped-runner', 'round-weave'];
    expect(ITEM_IDS.slice(0, first.length)).toEqual(first);
    expect(new Set(ITEM_IDS).size).toBe(ITEM_IDS.length);
    for (const id of ITEM_IDS) {
      expect(isItemId(id)).toBe(true);
    }
    for (const id of SPOT_IDS) expect(isItemId(id)).toBe(false);
  });

  it('accepts only a listed id, without coercion', () => {
    for (const value of [undefined, null, 0, '', 'round-weave ', 'toString', '__proto__', ['linen-box'], {}]) {
      expect(isItemId(value)).toBe(false);
    }
  });
});
