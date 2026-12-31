import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GATE_SWITCHES, gatesEverChosen, gateValue, setGateOverride, type GateSwitch } from '../config/gates';
import { choicesWait, RELEASE_SET, startWithReleaseSet } from './releaseSet';
import { differentSets, setCases, useSetDefaults } from './setFixtures';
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

function limitStorage(storage: Storage, room: number): void {
  vi.stubGlobal('localStorage', {
    ...storage,
    setItem: (key: string, value: string) => {
      if (value.length > room) throw new Error('storage is full');
      storage.setItem(key, value);
    },
  });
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

describe('the January set', () => {
  const inForce = () => Object.fromEntries(GATE_SWITCHES.map((sw) => [sw.key, gateValue(sw.key, true)]));
  const today = Object.fromEntries(GATE_SWITCHES.map((sw) => [sw.key, fallback(sw)]));
  const unrelated = GATE_SWITCHES.find((sw) => !(sw.key in RELEASE_SET) && sw.options.length > 1)!;

  it('lists existing options distinct from their provisional values', () => {
    for (const [key, option] of Object.entries(RELEASE_SET)) {
      const sw = GATE_SWITCHES.find((g) => g.key === key);
      expect(sw?.options.map((o) => o.id), key).toContain(option);
      expect(sw?.provisional, key).not.toBe(option);
    }
  });

  it('is the shop with its wallet, arranging and the wider room, and nothing else', () => {
    expect(RELEASE_SET).toEqual({ 'economy.wallet': 'on', 'economy.shop': 'on', 'home.arrange': 'on', 'home.room': 'wider' });
  });

  it('waits for a tap on the family site: entering dev mode there changes nothing and stores nothing', () => {
    useSetDefaults({});
    for (const host of ['ninchendogs.com', 'www.ninchendogs.com', 'ninchendogs.web.app', 'ninchendogs.firebaseapp.com']) {
      expect(startWithReleaseSet(host), host).toBe(false);
      expect(gatesEverChosen(), host).toBe(false);
      expect(stateOfDevice(), host).toBe('today');
    }
    expect(startWithReleaseSet('ninchendogs--next-1a2b3c4d.web.app')).toBe(true);
    expect(stateOfDevice()).toBe('set');
  });

  it('says whether dev mode would play another game than the one loaded without it', () => {
    expect(choicesWait()).toBe(false);
    applyChoices({ [unrelated.key]: another(unrelated) });
    expect(choicesWait()).toBe(true);
    // A choice that is today's own, or that no longer exists, changes nothing.
    applyChoices({});
    setGateOverride(unrelated.key, fallback(unrelated));
    expect(choicesWait()).toBe(false);
    setGateOverride(unrelated.key, 'an-option-that-does-not-exist');
    expect(choicesWait()).toBe(false);
  });

  it('leaves the garden still, on a fresh device and from the button alike', () => {
    expect(Object.keys(RELEASE_SET)).not.toContain('home.outsideLife');
    expect(startWithReleaseSet('localhost')).toBe(true);
    expect(gateValue('home.outsideLife', true)).toBe('still');
    expect(applyChoices(RELEASE_SET)).toBe(true);
    expect(gateValue('home.outsideLife', true)).toBe('still');
  });

  it('keeps a garden visitor the device chose earlier when dev mode is entered', () => {
    setGateOverride('home.outsideLife', 'bird');
    expect(startWithReleaseSet('localhost')).toBe(false);
    expect(gateValue('home.outsideLife', true)).toBe('bird');
  });

  it('sets exactly its own switches, and an earlier unrelated choice makes way', () => {
    setGateOverride(unrelated.key, another(unrelated));
    expect(applyChoices(RELEASE_SET)).toBe(true);
    expect(inForce()).toEqual({ ...today, ...RELEASE_SET });
    expect(applyChoices({})).toBe(true);
    expect(inForce()).toEqual(today);
  });

  it.each(setCases)('starts a fresh device on the $name set', ({ defaults, status }) => {
    useSetDefaults(defaults);
    expect(startWithReleaseSet('localhost')).toBe(true);
    expect(inForce()).toEqual({ ...today, ...RELEASE_SET });
    expect(stateOfDevice()).toBe(status);
    expect(startWithReleaseSet('localhost')).toBe(false);
    for (const sw of GATE_SWITCHES) expect(gateValue(sw.key, false), sw.key).toBe(fallback(sw));
  });

  it('leaves a stored choice as it is when dev mode is entered again, today included', () => {
    applyChoices({});
    expect(startWithReleaseSet('localhost')).toBe(false);
    expect(stateOfDevice()).toBe('today');
    setGateOverride(unrelated.key, another(unrelated));
    expect(startWithReleaseSet('localhost')).toBe(false);
    expect(inForce()).toEqual({ ...today, [unrelated.key]: another(unrelated) });
  });

  it.each(differentSets)('keeps today if part of the $name set is missing, then starts once there is room', ({ defaults }) => {
    useSetDefaults(defaults);
    const storage = memoryStorage();
    // From room for one choice to one character short of the whole set.
    const whole = JSON.stringify(RELEASE_SET).length;
    for (const room of [40, Math.floor(whole / 2), whole - 1]) {
      limitStorage(storage, room);
      expect(startWithReleaseSet('localhost'), String(room)).toBe(false);
      expect(stateOfDevice(), String(room)).toBe('today');
      expect(gatesEverChosen(), String(room)).toBe(false);
    }
    vi.stubGlobal('localStorage', storage);
    expect(startWithReleaseSet('localhost')).toBe(true);
    expect(stateOfDevice()).toBe('set');
  });

  it('starts on the whole set when only a choice already in force did not fit', () => {
    const storage = memoryStorage();
    const [key, option] = Object.entries(RELEASE_SET).at(-1)!;
    useSetDefaults({ [key]: option });
    const room = JSON.stringify(RELEASE_SET).length - 1;
    limitStorage(storage, room);
    expect(startWithReleaseSet('localhost')).toBe(true);
    expect(JSON.parse(storage.getItem(storage.key(0)!)!)).not.toHaveProperty([key]);
    expect(inForce()).toEqual({ ...today, ...RELEASE_SET });
    expect(stateOfDevice()).toBe('set');
  });

  it('keeps the set when clearing a choice already in force', () => {
    useSetDefaults({ 'home.room': 'wider' });
    expect(startWithReleaseSet('localhost')).toBe(true);
    setGateOverride('home.room', null);
    expect(inForce()).toEqual({ ...today, ...RELEASE_SET });
    expect(stateOfDevice()).toBe('set');
  });

  it('fits the button in 40 characters when only one short choice differs', () => {
    useSetDefaults({ ...RELEASE_SET, 'economy.shop': 'off' });
    limitStorage(memoryStorage(), 40);
    expect(applyChoices(RELEASE_SET)).toBe(true);
    expect(inForce()).toEqual({ ...today, ...RELEASE_SET });
    expect(stateOfDevice()).toBe('set');
    setGateOverride('economy.shop', null);
    expect(stateOfDevice()).toBe('today');
  });

  it.each(differentSets)('stays on today without storage for the $name set', ({ defaults }) => {
    useSetDefaults(defaults);
    vi.stubGlobal('localStorage', { ...memoryStorage(), setItem: () => { throw new Error('storage is full'); } });
    expect(startWithReleaseSet('localhost')).toBe(false);
    expect(stateOfDevice()).toBe('today');
  });

  it('changes nothing while dev mode is off', () => {
    applyChoices(RELEASE_SET);
    for (const sw of GATE_SWITCHES) expect(gateValue(sw.key, false), sw.key).toBe(fallback(sw));
  });

  it.each(differentSets)('tells today, the $name set and a mix apart by the options in force', ({ defaults }) => {
    useSetDefaults(defaults);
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

  it.each(differentSets)('restores earlier choices when storage takes only part of the $name set', ({ defaults }) => {
    useSetDefaults(defaults);
    const storage = memoryStorage();
    vi.stubGlobal('localStorage', storage);
    // The last size is one character short of what the button stores for the whole set.
    applyChoices(RELEASE_SET);
    const whole = storage.getItem(storage.key(0)!)!.length;
    storage.clear();
    setGateOverride(unrelated.key, another(unrelated));
    const earlier = inForce();
    for (const room of [40, Math.floor(whole / 2), whole - 1]) {
      limitStorage(storage, room);
      expect(applyChoices(RELEASE_SET), String(room)).toBe(false);
      expect(inForce(), String(room)).toEqual(earlier);
    }
  });

  it.each(differentSets)('says when the device did not keep the $name set or the return to today', ({ defaults }) => {
    useSetDefaults(defaults);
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
