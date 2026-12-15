import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GATE_SWITCHES, gateValue, setGateOverride, type GateSwitch } from '../config/gates';

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key) => map.get(key) ?? null,
    key: (index) => [...map.keys()][index] ?? null,
    removeItem: (key) => {
      map.delete(key);
    },
    setItem: (key, value) => {
      map.set(key, String(value));
    },
  };
}

const fallback = (sw: GateSwitch) => sw.decided ?? sw.provisional;
/** Any option of the switch other than the one it uses by default. */
const another = (sw: GateSwitch) => {
  const option = sw.options.find((o) => o.id !== fallback(sw));
  if (!option) throw new Error(`Gate switch ${sw.key} has only one option`);
  return option.id;
};

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage());
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('gate overrides', () => {
  it('every switch starts on its decided or recommended option, which is one of its options', () => {
    expect(GATE_SWITCHES.length).toBeGreaterThan(0);
    for (const sw of GATE_SWITCHES) {
      expect(sw.options.map((o) => o.id)).toContain(fallback(sw));
      expect(gateValue(sw.key, true)).toBe(fallback(sw));
      expect(gateValue(sw.key, false)).toBe(fallback(sw));
    }
  });

  it('round trips every option of every switch through setGateOverride and gateValue', () => {
    for (const sw of GATE_SWITCHES) {
      for (const option of sw.options) {
        setGateOverride(sw.key, option.id);
        expect(gateValue(sw.key, true)).toBe(option.id);
      }
      setGateOverride(sw.key, null);
      expect(gateValue(sw.key, true)).toBe(fallback(sw));
    }
  });

  it('applies overrides only while dev mode is on', () => {
    const sw = GATE_SWITCHES[0]!;
    setGateOverride(sw.key, another(sw));
    expect(gateValue(sw.key, true)).toBe(another(sw));
    expect(gateValue(sw.key, false)).toBe(fallback(sw));
  });

  it('keeps each switch separate', () => {
    // A decided switch may keep only its decided option; these need one to flip to.
    const [first, second] = GATE_SWITCHES.filter((sw) => sw.options.length > 1);
    if (!first || !second) return;
    setGateOverride(first.key, another(first));
    setGateOverride(second.key, another(second));
    setGateOverride(first.key, null);
    expect(gateValue(first.key, true)).toBe(fallback(first));
    expect(gateValue(second.key, true)).toBe(another(second));
  });

  it('ignores an override that names none of the switch options', () => {
    const sw = GATE_SWITCHES[0]!;
    setGateOverride(sw.key, 'an-option-that-does-not-exist');
    expect(gateValue(sw.key, true)).toBe(fallback(sw));
  });

  it('falls back calmly when storage is unreadable, unparsable or missing', () => {
    const sw = GATE_SWITCHES[0]!;
    vi.stubGlobal('localStorage', { ...memoryStorage(), getItem: () => '{not json' });
    expect(gateValue(sw.key, true)).toBe(fallback(sw));

    vi.stubGlobal('localStorage', {
      ...memoryStorage(),
      getItem: () => {
        throw new Error('storage is switched off');
      },
      setItem: () => {
        throw new Error('storage is switched off');
      },
    });
    expect(() => setGateOverride(sw.key, another(sw))).not.toThrow();
    expect(gateValue(sw.key, true)).toBe(fallback(sw));

    vi.stubGlobal('localStorage', undefined);
    expect(() => setGateOverride(sw.key, another(sw))).not.toThrow();
    expect(gateValue(sw.key, true)).toBe(fallback(sw));
  });

  it('names an unknown switch key instead of guessing', () => {
    expect(() => gateValue('no.such.switch', true)).toThrow(/no\.such\.switch/);
  });
});
