import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GATE_SWITCHES, gatesEverChosen, gateValue, setGateOverride, type GateSwitch } from '../config/gates';
import { RELEASE_SET, startWithReleaseSet } from './releaseSet';
import { applyChoices, stateOfDevice } from './tabs/GatesTab';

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

describe('the Dec 24 set', () => {
  const inForce = () => Object.fromEntries(GATE_SWITCHES.map((sw) => [sw.key, gateValue(sw.key, true)]));
  const today = Object.fromEntries(GATE_SWITCHES.map((sw) => [sw.key, fallback(sw)]));
  const unrelated = GATE_SWITCHES.find((sw) => !(sw.key in RELEASE_SET) && sw.options.length > 1)!;

  it('lists only switches and options that exist, each one different from today', () => {
    for (const [key, option] of Object.entries(RELEASE_SET)) {
      const sw = GATE_SWITCHES.find((g) => g.key === key);
      expect(sw?.options.map((o) => o.id), key).toContain(option);
      expect(sw?.provisional, key).not.toBe(option);
    }
  });

  it('leaves the garden still, on a fresh device and from the button alike', () => {
    expect(Object.keys(RELEASE_SET)).not.toContain('home.outsideLife');
    expect(startWithReleaseSet()).toBe(true);
    expect(gateValue('home.outsideLife', true)).toBe('still');
    expect(applyChoices(RELEASE_SET)).toBe(true);
    expect(gateValue('home.outsideLife', true)).toBe('still');
  });

  it('keeps a garden visitor the device chose earlier when dev mode is entered', () => {
    setGateOverride('home.outsideLife', 'bird');
    expect(startWithReleaseSet()).toBe(false);
    expect(gateValue('home.outsideLife', true)).toBe('bird');
  });

  it('sets exactly its own switches, and an earlier unrelated choice makes way', () => {
    setGateOverride(unrelated.key, another(unrelated));
    expect(applyChoices(RELEASE_SET)).toBe(true);
    expect(inForce()).toEqual({ ...today, ...RELEASE_SET });
    expect(applyChoices({})).toBe(true);
    expect(inForce()).toEqual(today);
  });

  it('is on by default on a device that has stored no choice', () => {
    expect(startWithReleaseSet()).toBe(true);
    expect(stateOfDevice()).toBe('set');
    expect(startWithReleaseSet()).toBe(false);
    for (const sw of GATE_SWITCHES) expect(gateValue(sw.key, false), sw.key).toBe(fallback(sw));
  });

  it('leaves a stored choice as it is when dev mode is entered again, today included', () => {
    applyChoices({});
    expect(startWithReleaseSet()).toBe(false);
    expect(stateOfDevice()).toBe('today');
    setGateOverride(unrelated.key, another(unrelated));
    expect(startWithReleaseSet()).toBe(false);
    expect(inForce()).toEqual({ ...today, [unrelated.key]: another(unrelated) });
  });

  it('keeps today when storage takes only part of the set, and starts on the set once there is room', () => {
    const storage = memoryStorage();
    // From room for one choice to one character short of the whole set.
    const whole = JSON.stringify(RELEASE_SET).length;
    for (const room of [40, Math.floor(whole / 2), whole - 1]) {
      vi.stubGlobal('localStorage', {
        ...storage,
        setItem: (key: string, value: string) => {
          if (value.length > room) throw new Error('storage is full');
          storage.setItem(key, value);
        },
      });
      expect(startWithReleaseSet(), String(room)).toBe(false);
      expect(stateOfDevice(), String(room)).toBe('today');
      expect(gatesEverChosen(), String(room)).toBe(false);
    }
    vi.stubGlobal('localStorage', storage);
    expect(startWithReleaseSet()).toBe(true);
    expect(stateOfDevice()).toBe('set');
  });

  it('stays on today when storage is not available', () => {
    vi.stubGlobal('localStorage', { ...memoryStorage(), setItem: () => { throw new Error('storage is full'); } });
    expect(startWithReleaseSet()).toBe(false);
    expect(stateOfDevice()).toBe('today');
  });

  it('changes nothing while dev mode is off', () => {
    applyChoices(RELEASE_SET);
    for (const sw of GATE_SWITCHES) expect(gateValue(sw.key, false), sw.key).toBe(fallback(sw));
  });

  it('tells today, the set and a mix apart by the options in force', () => {
    expect(stateOfDevice()).toBe('today');
    applyChoices(RELEASE_SET);
    expect(stateOfDevice()).toBe('set');
    // A stored option that no longer exists is not in force, so it does not count.
    setGateOverride(unrelated.key, 'an-option-that-does-not-exist');
    expect(stateOfDevice()).toBe('set');
    setGateOverride(unrelated.key, another(unrelated));
    expect(stateOfDevice()).toBe('mix');
    applyChoices(RELEASE_SET);
    setGateOverride(Object.keys(RELEASE_SET)[0]!, null);
    expect(stateOfDevice()).toBe('mix');
  });

  it('puts the earlier choices back when storage refuses part of the way through', () => {
    const storage = memoryStorage();
    vi.stubGlobal('localStorage', storage);
    // The last size is one character short of what the button stores for the whole set.
    applyChoices(RELEASE_SET);
    const whole = storage.getItem(storage.key(0)!)!.length;
    storage.clear();
    setGateOverride(unrelated.key, another(unrelated));
    const earlier = inForce();
    for (const room of [40, Math.floor(whole / 2), whole - 1]) {
      vi.stubGlobal('localStorage', {
        ...storage,
        setItem: (key: string, value: string) => {
          if (value.length > room) throw new Error('storage is full');
          storage.setItem(key, value);
        },
      });
      expect(applyChoices(RELEASE_SET), String(room)).toBe(false);
      expect(inForce(), String(room)).toEqual(earlier);
    }
  });

  it('says when the device did not keep the choices', () => {
    const refuse = () => {
      throw new Error('storage is full');
    };
    const storage = memoryStorage();
    vi.stubGlobal('localStorage', { ...storage, setItem: refuse });
    expect(applyChoices(RELEASE_SET)).toBe(false);
    expect(stateOfDevice()).toBe('today');

    vi.stubGlobal('localStorage', storage);
    applyChoices(RELEASE_SET);
    vi.stubGlobal('localStorage', { ...storage, setItem: refuse });
    expect(applyChoices({})).toBe(false);
    expect(stateOfDevice()).toBe('set');
  });
});
