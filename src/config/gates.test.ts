import { describe, expect, test, vi } from 'vitest';
import { GATE_SWITCHES, gateValue } from './gates';

describe('gate switches', () => {
  test('every key is used once', () => {
    const keys = GATE_SWITCHES.map((sw) => sw.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  test('every switch names options it offers', () => {
    for (const sw of GATE_SWITCHES) {
      const ids = sw.options.map((o) => o.id);
      expect(ids, sw.key).toContain(sw.provisional);
      if (sw.decided !== undefined) expect(ids, sw.key).toContain(sw.decided);
      if (sw.recommended !== undefined) expect(ids, sw.key).toContain(sw.recommended);
    }
  });

  test('a switch still waiting on the owner offers a real choice of at least two options', () => {
    // A question with one answer cannot be flipped on a phone; it belongs in docs/DECISIONS.md as
    // an open item instead, until there is something to compare.
    for (const sw of GATE_SWITCHES.filter((s) => s.decided === undefined)) {
      expect(sw.options.length, sw.key).toBeGreaterThanOrEqual(2);
    }
  });

  test('without dev mode a switch reads its decided option, or else its provisional one', () => {
    for (const sw of GATE_SWITCHES) expect(gateValue(sw.key, false)).toBe(sw.decided ?? sw.provisional);
  });

  test.each([
    ['care.boost', 'attentive', 'none'],
    ['care.waterRefill', 'glance-caption', 'held'],
    ['care.waterRefill', 'glance-caption', 'caption'],
  ])('%s keeps %s even with the earlier %s setting', (key, approved, previous) => {
    const sw = GATE_SWITCHES.find((s) => s.key === key);
    expect(sw?.gate).toBe('G4');
    expect(sw?.decided).toBe(approved);
    expect(sw?.options.map((o) => o.id)).toEqual([approved]);
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ [key]: previous }) });
    try {
      expect(gateValue(key, true)).toBe(approved);
      expect(gateValue(key, false)).toBe(approved);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
