import { afterEach, describe, expect, test, vi } from 'vitest';
import { GATE_SWITCHES, gatesEverChosen, gateValue } from './gates';

describe('stored gate choices', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  test.each([
    ['no choice yet', null, false],
    ['back to today', '{}', true],
    ['a saved option', '{"home.daylight":"local-clock"}', true],
  ] as const)('%s', (_, stored, chosen) => {
    const getItem = vi.fn(() => stored);
    const setItem = vi.fn();
    vi.stubGlobal('localStorage', { getItem, setItem });
    expect(gatesEverChosen()).toBe(chosen);
    expect(getItem).toHaveBeenCalledWith('ninchendogs.gates.v1');
    expect(setItem).not.toHaveBeenCalled();
  });

  // Phone answers on issue #55, with the gate and comment number for each choice.
  test.each([
    ['care.foodLook', 'pieces', 'heap'],          // G25, 7939685389
    ['hud.sceneControls', 'outline', 'plates'],   // G21, 7971646084
    ['home.daylight', 'local-clock', 'daytime'],  // G26, 7971646463
    ['home.outside', 'pocket-park', 'painted'],   // G26, 7971646463
    ['care.pour', 'pour', 'instant'],             // G25, 7971646812
    ['play.dragToss', 'drag', 'button'],          // G24, 7995262055
    ['economy.wallet', 'on', 'off'],              // G14, 8270085219
    ['economy.shop', 'on', 'off'],                // G14, 8270085219
    ['home.arrange', 'on', 'off'],                // G15, 8270085219
    ['home.room', 'wider', 'today'],              // G15, 8270085219
    ['home.closeUp', 'close-up', 'room'],         // G20, 8301335923
  ] as const)('%s keeps %s in ordinary play and allows %s in dev mode', (key, approved, earlier) => {
    const stored = JSON.stringify({ [key]: earlier });
    vi.stubGlobal('localStorage', { getItem: (name: string) => name === 'ninchendogs.gates.v1' ? stored : null });

    expect(gateValue(key, false)).toBe(approved);
    expect(gateValue(key, true)).toBe(earlier);
    expect(GATE_SWITCHES.find((sw) => sw.key === key)?.decided).toBe(approved);
  });

  test('keeps earlier choices when storage is unavailable', () => {
    vi.stubGlobal('localStorage', undefined);
    expect(gatesEverChosen()).toBe(true);
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('Storage is unavailable'); } });
    expect(gatesEverChosen()).toBe(true);
  });
});

describe('gate switches', () => {
  // The first id is today's play, then the recommendation and any other comparisons.
  test.each([
    ['home.closeUp', 'G20', 'room', 'close-up', 'close-up-expressions'],
    ['hud.sceneControls', 'G21', 'plates', 'outline', 'plain', 'outline-scrim'],
    ['move.toys', 'G22', 'walk-round', 'walk-on'],
    ['move.sideBySide', 'G22', 'today', 'closer'],
    ['rest.beds', 'G22', 'favourites', 'beds-in-turn'],
    ['care.waterBowl', 'G23', 'steady', 'lively'],
    ['play.dragToss', 'G24', 'button', 'drag'],
    ['play.tossFeel', 'G24', 'today', 'steady'],
    ['play.fetchPractice', 'G24', 'today', 'practice'],
    ['care.foodLook', 'G25', 'heap', 'pieces'],
    ['care.pour', 'G25', 'instant', 'pour'],
    ['home.outside', 'G26', 'painted', 'pocket-park', 'cottage-garden', 'courtyard'],
    ['home.outsideLife', 'G26', 'still', 'bird'],
    ['home.daylight', 'G26', 'daytime', 'local-clock', 'local-clock-lamps'],
    ['economy.wallet', 'G14', 'off', 'on'],
    ['economy.shop', 'G14', 'off', 'on'],
    ['home.room', 'G15', 'today', 'wider'],
    ['home.arrange', 'G15', 'off', 'on'],
    ['captions.variety', 'G29', 'today', 'varied'],
    ['home.roomWag', 'G30', 'today', 'wag'],
  ])('%s keeps its release choices separate from the recommendation', (key, gate, provisional, recommended, ...others) => {
    const sw = GATE_SWITCHES.find((s) => s.key === key);
    expect(sw).toMatchObject({ gate, provisional, recommended });
    const choices = [provisional, recommended, ...others];
    expect(sw?.options.map((o) => o.id).sort()).toEqual(choices.sort());
    expect(sw?.options.every((o) => o.label.trim())).toBe(true);
    const usual = sw?.decided ?? provisional;
    try {
      for (const option of [...choices, 'unlisted']) {
        vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ [key]: option }) });
        expect(gateValue(key, true)).toBe(option === 'unlisted' ? usual : option);
        expect(gateValue(key, false)).toBe(usual);
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });

  // The owner, 2026-12-31, issue 55 (8248216566): no zoomed-out view for a toss.
  test('the view stays for a toss, whatever a device saved earlier', () => {
    const key = 'home.tossView';
    const sw = GATE_SWITCHES.find((s) => s.key === key);
    expect(sw).toMatchObject({ gate: 'G2', provisional: 'stay', decided: 'stay' });
    expect(sw?.recommended).toBeUndefined();
    expect(sw?.options.map((o) => o.id)).toEqual(['stay']);
    try {
      for (const choice of ['widen', 'stay', 'nearer', 'unlisted']) {
        vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ [key]: choice }) });
        expect(gateValue(key, true)).toBe('stay');
        expect(gateValue(key, false)).toBe('stay');
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });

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
