import { describe, expect, it } from 'vitest';
import { WANT_CAP } from './types';
import { easeWant, initialWants, NOTICE_AT, noticeableWant, riseWants } from './wants';

const rates = { snack: 0.06, drink: 0.07, attention: 0.08, play: 0.07, rest: 0.05, tidy: 0.5 };

describe('wants', () => {
  it('rise only with sim time and never above the mild cap', () => {
    let w = initialWants();
    expect(riseWants(w, rates, 0)).toEqual(w);
    for (let i = 0; i < 60 * 60 * 30; i++) w = riseWants(w, rates, 1 / 60);
    for (const v of Object.values(w)) expect(v).toBe(WANT_CAP);
  });

  it('ease with care and never go below zero', () => {
    expect(easeWant(initialWants(), 'snack', 5).snack).toBe(0);
    expect(easeWant(initialWants(), 'snack', -1).snack).toBe(initialWants().snack);
  });

  it('show the most noticeable want at or above the threshold, ignoring tidy', () => {
    const calm = initialWants();
    expect(noticeableWant({ wants: calm })).toBeNull();
    expect(noticeableWant({ wants: { ...calm, play: NOTICE_AT } })).toBe('play');
    expect(noticeableWant({ wants: { ...calm, play: 0.5, snack: 0.6 } })).toBe('snack');
    expect(noticeableWant({ wants: { ...calm, tidy: WANT_CAP } })).toBeNull();
    // Ties go to the earlier want in WANT_IDS.
    expect(noticeableWant({ wants: { ...calm, drink: 0.5, snack: 0.5 } })).toBe('snack');
  });
});
