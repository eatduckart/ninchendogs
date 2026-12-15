import { describe, expect, test } from 'vitest';
import { createTapCounter, DEV_TAP_GAP_MS, DEV_TAPS } from './devTaps';

function tapper() {
  let t = 0;
  const tap = createTapCounter(() => t);
  return {
    tap: (afterMs = 200) => {
      t += afterMs;
      return tap();
    },
  };
}

describe('the hidden dev-mode switch', () => {
  test('seven quick taps answer true on the seventh', () => {
    expect(DEV_TAPS).toBe(7);
    const { tap } = tapper();
    const answers = Array.from({ length: 7 }, () => tap());
    expect(answers).toEqual([false, false, false, false, false, false, true]);
  });

  test('fourteen quick taps answer true twice', () => {
    const { tap } = tapper();
    const answers = Array.from({ length: 14 }, () => tap());
    expect(answers.filter(Boolean)).toHaveLength(2);
    expect(answers[13]).toBe(true);
  });

  test('a pause longer than the gap starts the count again', () => {
    const { tap } = tapper();
    for (let i = 0; i < 6; i += 1) expect(tap()).toBe(false);
    expect(tap(DEV_TAP_GAP_MS + 1)).toBe(false);
    for (let i = 0; i < 5; i += 1) expect(tap()).toBe(false);
    expect(tap()).toBe(true);
  });

  test('a tap exactly at the gap still counts', () => {
    const { tap } = tapper();
    for (let i = 0; i < 6; i += 1) tap(DEV_TAP_GAP_MS);
    expect(tap(DEV_TAP_GAP_MS)).toBe(true);
  });
});
