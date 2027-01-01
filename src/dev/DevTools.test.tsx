// @vitest-environment happy-dom
import { signal } from '@preact/signals';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { GATE_SWITCHES, gateValue, setGateOverride } from '../config/gates';
import { DEFAULT_SETTINGS, type Settings } from '../config/settings';
import { MOOD_IDS, type DogPack, type MoodId, type MoodPose } from '../dogs/types';
import { WANT_IDS, type WantId } from '../game/ids';
import { WANT_CAP, type DogState, type World } from '../sim/types';
import { allWants } from './cheats';
import { closeDevTools, openDevTools } from './index';
import { entries } from './log';
import { RELEASE_SET } from './releaseSet';
import { setCases, useSetDefaults } from './setFixtures';
import { activeTab, sandboxInUse, TAB_IDS, timeScale } from './state';
import type { GameView } from '../engine/types';
import type { AccountDevHooks, AccountDevInfo, DevHooks } from './types';

vi.mock('../pwa', async () => {
  const { signal: makeSignal } = await import('@preact/signals');
  return {
    serviceWorkerInfo: vi.fn(async () => ({ state: 'activated', scope: '/' })),
    clearCaches: vi.fn(async () => undefined),
    updateReady: makeSignal(false),
  };
});

const clip = (name: string) => ({ clip: name, seconds: 1 });

/** A complete pack for a made-up dog: the panel must work from pack data alone. */
const testPack: DogPack = {
  id: 'test-dog',
  name: 'Test dog',
  gentle: true,
  model: { url: '/dogs/test-dog/model.glb', sha256: '0'.repeat(64), bytes: 2_000_000, triangles: 12_000, visualYaw: 0, heightM: 0.4, rig: 'meshy-quadruped-v1' },
  bones: { root: 'root', neck: 'neck', head: 'head' },
  morphs: {},
  actions: {
    idle: { kind: 'loop', clip: clip('idle'), tags: ['calm'] },
    walk: { kind: 'loop', clip: clip('walk'), metresPerSecond: 0.6, tags: ['active'] },
    sit: { kind: 'posture', enter: clip('sit_in'), hold: clip('sit'), exit: clip('sit_out'), tags: ['calm'] },
    lie: { kind: 'posture', enter: clip('lie_in'), hold: clip('lie'), exit: clip('lie_out'), tags: ['rest'] },
    eat: { kind: 'loop', clip: clip('eat'), tags: ['food'] },
    greet: { kind: 'once', clip: clip('greet'), tags: ['social'] },
  },
  moods: Object.fromEntries(MOOD_IDS.map((m) => [m, {}])) as Record<MoodId, MoodPose>,
  outfits: [{ id: 'scarf', labelKey: 'outfit.scarf', render: {} }],
  defaultOutfit: 'seasonal',
  personality: { sociability: 0.6, playfulness: 0.5, learnRate: 0.5, focus: 0.4, foodDrive: 0.7, energy: 0.5, boldness: 0.5, pickiness: 0.2, crowdTolerance: 0.5 },
  wantRates: Object.fromEntries(WANT_IDS.map((w) => [w, 0.01])) as Record<WantId, number>,
  preferences: { favouriteFood: 'salmon', ordinaryFood: 'kibble', favouriteToy: 'ball', napSpot: 'bed-1', sunbeamLover: true },
  sounds: {},
  walkSpeed: 0.6,
  radius: 0.2,
  body: { rearM: 0.2, halfWidthM: 0.1 },
};

const testDog: DogState = {
  id: 'test-dog',
  pos: { x: 0.1, z: 0.2 },
  heading: 0,
  speed: 0,
  action: 'idle',
  actionStartedAt: 0,
  posturePhase: null,
  posture: 'stand',
  mood: 'content',
  wants: { ...allWants(0), snack: 0.3 },
  attentive: 0.2,
  lookAt: null,
  holding: null,
  petting: null,
  rng: 1,
};

/** Sign-in as the panel sees it: already masked, signed in to the preview slot. */
function fakeAccountDev(info: Partial<AccountDevInfo> = {}) {
  const calls: string[] = [];
  let forcedFlow: AccountDevInfo['forcedFlow'] = null;
  const account: AccountDevHooks = {
    info: () => ({
      status: 'signed-in',
      label: 'a•••@example.com',
      uid: 'abc123…',
      providers: ['google.com'],
      host: 'preview',
      authDomain: 'auth.example.test',
      flow: forcedFlow ?? 'popup',
      forcedFlow,
      emulators: false,
      cloudSlot: 'preview',
      sync: 'synced',
      last: { at: 0, result: 'pushed', code: null, cloudRev: 4, deviceRev: 7, reason: 'sign-in' },
      ...info,
    }),
    syncNow: () => calls.push('sync now'),
    setForcedFlow: (flow) => {
      forcedFlow = flow;
      calls.push(`flow ${flow ?? 'automatic'}`);
    },
  };
  return { account, calls };
}

function fakeHooks() {
  const calls: string[] = [];
  let sandbox = false;
  let world: World = {
    t: 12,
    tick: 720,
    dogs: { 'test-dog': testDog },
    order: ['test-dog'],
    bowls: { food: null, foodLeft: 0, water: 1 },
    toys: {},
    events: [],
  };
  const hooks: DevHooks = {
    world: () => world,
    packs: () => [testPack],
    view: () => null,
    mind: () => null,
    patchDog: (id, patch) => {
      calls.push(`patch ${id} ${JSON.stringify(patch)}`);
      const dog = world.dogs[id];
      if (dog) world = { ...world, dogs: { ...world.dogs, [id]: { ...dog, ...patch } } };
    },
    setTimeScale: (scale) => calls.push(`scale ${scale}`),
    skipSeconds: (seconds) => calls.push(`skip ${seconds}`),
    enterSandbox: () => {
      calls.push('enter sandbox');
      sandbox = true;
    },
    inSandbox: () => sandbox,
    saveJson: () => '{"schema":1,"rev":3}',
    sandboxWallet: () => null,
    tryWalletMeal: () => { calls.push('sample meal'); return true; },
    saveKept: async () => true,
    saveWaits: () => null,
    playsChoices: () => true,
    canTryPieces: () => false,
    tryPieces: () => { calls.push('sample pieces'); return true; },
    resetSandbox: () => calls.push('reset sandbox'),
  };
  const dev = fakeAccountDev();
  return { hooks, calls, account: dev.account, accountCalls: dev.calls };
}

const byTestId = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);

function button(text: string): HTMLButtonElement {
  const found = [...document.querySelectorAll<HTMLButtonElement>('#dev-tools button')].find((b) => b.textContent?.trim() === text);
  if (!found) throw new Error(`No dev button reads "${text}"`);
  return found;
}

async function openPanel(settings = signal<Settings>({ ...DEFAULT_SETTINGS, devMode: true }), view: DevHooks['view'] = () => null) {
  const fake = fakeHooks();
  fake.hooks.view = view;
  await act(() => openDevTools({ hooks: fake.hooks, settings, version: '0.1.0 · test', account: fake.account }));
  await act(() => byTestId('dev-toggle')?.click());
  return { ...fake, settings };
}

async function showTab(id: (typeof TAB_IDS)[number]) {
  await act(() => byTestId(`dev-tab-${id}`)?.click());
}

beforeEach(() => {
  localStorage.clear();
  activeTab.value = 'build';
  timeScale.value = 1;
  sandboxInUse.value = false;
});

afterEach(() => {
  closeDevTools();
  vi.restoreAllMocks();
});

describe('dev tools', () => {
  it('stays away while dev mode is off', async () => {
    const { hooks } = fakeHooks();
    const settings = signal<Settings>({ ...DEFAULT_SETTINGS, devMode: false });
    await act(() => openDevTools({ hooks, settings, version: 'test', account: fakeAccountDev().account }));
    expect(document.getElementById('dev-tools')).toBeNull();
  });

  it('shows a Dev button that opens and closes the panel', async () => {
    const fake = fakeHooks();
    const settings = signal<Settings>({ ...DEFAULT_SETTINGS, devMode: true });
    await act(() => openDevTools({ hooks: fake.hooks, settings, version: 'test', account: fake.account }));
    await act(() => openDevTools({ hooks: fake.hooks, settings, version: 'test', account: fake.account }));
    expect(document.querySelectorAll('#dev-tools')).toHaveLength(1);

    const toggle = byTestId('dev-toggle')!;
    expect(toggle.textContent).toBe('Dev');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    await act(() => toggle.click());
    expect(byTestId('dev-panel')).not.toBeNull();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    await act(() => button('Close').click());
    expect(byTestId('dev-panel')).toBeNull();
  });

  it('draws every tab without a problem', async () => {
    const warn = vi.spyOn(console, 'warn');
    await openPanel();
    for (const id of TAB_IDS) {
      await showTab(id);
      expect(byTestId(`dev-tab-${id}`)?.getAttribute('aria-selected')).toBe('true');
      expect(document.getElementById('dev-tabpanel')?.textContent).not.toContain('could not draw');
    }
    expect(warn).not.toHaveBeenCalled();
  });

  it('moves arrow-key focus between tabs', async () => {
    await openPanel();
    const tabs = byTestId('dev-tab-build')!.parentElement!;
    await act(() => {
      tabs.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    });
    expect(activeTab.value).toBe('perf');
    await act(() => {
      tabs.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    });
    expect(activeTab.value).toBe(TAB_IDS[TAB_IDS.length - 1]);
  });

  it('moves the session to the sandbox before any cheat reaches the sim', async () => {
    const { calls } = await openPanel();
    await showTab('state');
    await act(() => button('All ready').click());
    expect(calls).toEqual(['enter sandbox', `patch test-dog ${JSON.stringify({ wants: allWants(WANT_CAP) })}`]);
    expect(byTestId('dev-toggle')?.textContent).toBe('Dev · sandbox');

    await act(() => button('2×').click());
    await act(() => button('+1 minute').click());
    expect(calls.slice(2)).toEqual(['scale 2', 'skip 60']); // already in the sandbox: no second entry
  });

  it('never lets a want go above the gentle cap', async () => {
    const { calls } = await openPanel();
    await showTab('state');
    // `snack` is above zero, so its button clears it; `drink` is at zero, so its button sets it ready.
    await act(() => button('Ready').click());
    const patch = JSON.parse(calls.at(-1)!.replace(/^patch test-dog /, '')) as { wants: Record<WantId, number> };
    expect(Math.max(...Object.values(patch.wants))).toBeLessThanOrEqual(WANT_CAP);
  });

  it('shows only the approved choices for attention and fresh water', async () => {
    await openPanel();
    await showTab('gates');
    for (const [key, value] of [['care.boost', 'attentive'], ['care.waterRefill', 'glance-caption']]) {
      const choices = [...document.querySelectorAll<HTMLInputElement>(`input[name="dev-gate-${key}"]`)];
      expect(choices.map((item) => item.value)).toEqual([value]);
      expect(choices[0].checked).toBe(true);
      expect(choices[0].closest('label')?.textContent).toContain('(decided)');
    }
  });

  it('writes gate switch choices as per-device overrides', async () => {
    await openPanel();
    await showTab('gates');
    const sw = GATE_SWITCHES[0]!;
    const other = sw.options.find((o) => o.id !== (sw.decided ?? sw.provisional))!;
    const radio = document.querySelector<HTMLInputElement>(`input[name="dev-gate-${sw.key}"][value="${other.id}"]`)!;
    await act(() => radio.click());
    expect(gateValue(sw.key, true)).toBe(other.id);
    expect(document.getElementById('dev-tabpanel')?.textContent).toContain('reload to apply');
  });

  it('reads how tall each dog stands on screen beside the camera switch', async () => {
    const framing = [{ dog: 'test-dog', heightPx: 118.4, box: { left: 100, top: 300, right: 220, bottom: 420 } }];
    await openPanel(undefined, () => ({ debug: { framing: () => framing } }) as unknown as GameView);
    await showTab('gates');
    const line = byTestId('dev-dog-framing');
    expect(line?.textContent).toBe('On screen now: Test dog about 118 px tall.');
    expect(JSON.parse(line?.dataset.framing ?? '[]')).toEqual(framing);
  });

  it('takes itself away when dev mode turns off', async () => {
    const { settings } = await openPanel();
    await act(() => {
      settings.value = { ...settings.value, devMode: false };
    });
    expect(document.getElementById('dev-tools')).toBeNull();
  });

  it('adds sample pieces on the Save tab only inside a sandbox whose home loaded with arranging on', async () => {
    const fake = await openPanel();
    await showTab('save');
    setGateOverride('home.arrange', 'on');
    try {
      await act(() => button('Move to the sandbox').click());
      // Chosen in Gates, and the home has yet to load with it.
      expect(byTestId('dev-pieces')).toBeNull();
      fake.hooks.canTryPieces = () => true;
      await act(() => button('Refresh').click());
      await act(() => byTestId('dev-pieces')!.click());
      expect(fake.calls).toEqual(['enter sandbox', 'sample pieces']);
    } finally {
      setGateOverride('home.arrange', null);
    }
  });

  it('offers a sample meal on the Save tab only inside the sandbox with the wallet on', async () => {
    const fake = await openPanel();
    await showTab('save');
    expect(byTestId('dev-wallet-meal')).toBeNull();
    await act(() => button('Move to the sandbox').click());
    expect(byTestId('dev-wallet-meal')).toBeNull();
    let earned = 2;
    fake.hooks.sandboxWallet = () => ({ earned, available: earned + 10 });
    fake.hooks.tryWalletMeal = () => { earned++; return true; };
    await act(() => button('Refresh').click());
    expect(byTestId('dev-wallet-meal')).not.toBeNull();
    await act(() => byTestId('dev-wallet-meal')!.click());
    expect(earned).toBe(3);
    expect(byTestId('dev-wallet')?.textContent).toContain('13');
    expect(fake.calls).toEqual(['enter sandbox']);
  });

  it('refreshes a held sandbox without confirming a sample', async () => {
    const fake = await openPanel();
    await showTab('save');
    fake.hooks.sandboxWallet = () => ({ earned: 2, available: 12 });
    await act(() => button('Move to the sandbox').click());
    const sample = byTestId('dev-wallet-meal')!;
    fake.hooks.tryWalletMeal = () => {
      fake.hooks.sandboxWallet = () => null;
      return false;
    };
    await act(() => sample.click());
    expect(byTestId('dev-wallet-meal')).toBeNull();
    expect(document.getElementById('dev-tabpanel')?.textContent).not.toContain('Meal credit added');
    expect(document.getElementById('dev-tabpanel')?.textContent).toContain('The sandbox total stayed the same.');
  });

  it('shows sign-in and sync on the Save tab, with Sync now and the flow choice', async () => {
    const fake = await openPanel();
    await showTab('save');
    const text = document.getElementById('dev-tabpanel')?.textContent ?? '';
    for (const shown of ['Cloud', 'signed-in', 'a•••@example.com', 'abc123…', 'google.com', 'preview', 'auth.example.test', 'synced', 'pushed', 'sign-in', '4 / 7']) {
      expect(text).toContain(shown);
    }
    expect(text).toContain('the sandbox never leaves this device');
    await act(() => byTestId('dev-sync-now')?.click());
    expect(fake.accountCalls).toEqual(['sync now']);
    await act(() => button('Redirect').click());
    expect(fake.accountCalls).toContain('flow redirect');
    expect(button('Redirect').getAttribute('aria-pressed')).toBe('true');
    expect(document.getElementById('dev-tabpanel')?.textContent).toContain('redirect (forced)');
    await act(() => button('Automatic').click());
    expect(fake.accountCalls).toContain('flow automatic');
  });

  it('reloads for a set only once the save is on the device, and otherwise says how to', async () => {
    useSetDefaults({});
    const reload = vi.spyOn(location, 'reload').mockImplementation(() => {});
    const fake = await openPanel();
    let settle!: (kept: boolean) => void;
    fake.hooks.saveKept = () => new Promise((resolve) => { settle = resolve; });
    await showTab('gates');
    await act(() => button('Try the January set').click());
    expect(gateValue('economy.shop', true)).toBe('on');
    expect(reload).not.toHaveBeenCalled();
    await act(async () => settle(true));
    expect(reload).toHaveBeenCalledOnce();
  });

  it('says that a tap is worked on, and says what a reload would leave out until the write lands', async () => {
    useSetDefaults({});
    const reload = vi.spyOn(location, 'reload').mockImplementation(() => {});
    const fake = await openPanel(), waits = signal<'write' | 'visit' | null>('write');
    const settles: ((kept: boolean) => void)[] = [];
    fake.hooks.saveKept = () => new Promise((resolve) => { settles.push(resolve); });
    fake.hooks.saveWaits = () => waits.value;
    await showTab('gates');
    const line = () => document.querySelector('#dev-tabpanel [role="status"]')?.textContent;
    const lastNote = () => entries().at(-1)?.message;
    await act(() => button('Try the January set').click());
    expect(line()).toContain('Waiting for the save');
    expect(lastNote()).not.toContain('reloading');
    await act(async () => settles[0](false));
    expect(reload).not.toHaveBeenCalled();
    expect(line()).toContain('A reload now would leave it out');
    await act(async () => { waits.value = 'visit'; });
    expect(line()).toContain('This visit is not being saved on this device');
    expect(line()).toContain('Save a copy');
    expect(lastNote()).toContain('not reloaded');
    await act(async () => { waits.value = null; });
    expect(line()).not.toContain('leave it out');
    expect(line()).toContain('Tap Reload now');

    // A single switch after it is its own choice: the line goes, and an answer still on its way reloads nothing.
    await act(() => button('Back to today').click());
    const sw = GATE_SWITCHES.find((s) => s.options.length > 1)!;
    const other = sw.options.find((o) => o.id !== gateValue(sw.key, true))!;
    await act(() => document.querySelector<HTMLInputElement>(`input[name="dev-gate-${sw.key}"][value="${other.id}"]`)!.click());
    expect(line()).toBe('');
    await act(async () => settles[1](true));
    expect(reload).not.toHaveBeenCalled();
    expect(line()).toBe('');
  });

  it('says so when the home on screen still plays other choices', async () => {
    const fake = await openPanel();
    await showTab('gates');
    const text = () => byTestId('dev-release-state')?.textContent;
    expect(text()).not.toContain('on screen');
    fake.hooks.playsChoices = () => false;
    await showTab('log');
    await showTab('gates');
    expect(text()).toContain('The game on screen plays other choices until it is reloaded.');
  });

  it.each(setCases)('tries the $name set and returns to today with one reload per tap', async ({ defaults, status }) => {
    useSetDefaults(defaults);
    const inForce = () => Object.fromEntries(GATE_SWITCHES.map((sw) => [sw.key, gateValue(sw.key, true)]));
    const today = inForce();
    // What the next load would read, noted at the moment of each reload.
    const loads: Record<string, string>[] = [];
    vi.spyOn(location, 'reload').mockImplementation(() => void loads.push(inForce()));
    await openPanel();
    await showTab('gates');
    const line = () => byTestId('dev-release-state')?.textContent;
    expect(document.getElementById('dev-tabpanel')?.textContent).toContain('then the game reloads by itself');
    expect(document.getElementById('dev-tabpanel')?.textContent).toContain('Back to today keeps all of it');
    expect(document.getElementById('dev-tabpanel')?.textContent).toContain('The sandbox is not kept');
    expect(line()).toBe("This device is set to today's game.");
    expect(document.getElementById('dev-tabpanel')?.textContent?.includes("All of it is part of today's game now")).toBe(status === 'today');

    const unrelated = GATE_SWITCHES.find((sw) => !(sw.key in RELEASE_SET) && sw.options.length > 1)!;
    const other = unrelated.options.find((o) => o.id !== today[unrelated.key])!;
    const chooseOther = () => document.querySelector<HTMLInputElement>(`input[name="dev-gate-${unrelated.key}"][value="${other.id}"]`)!.click();
    await act(chooseOther);
    expect(line()).toBe("This device is set to a mix: neither today's game nor the January set.");
    expect(loads).toEqual([]);

    await act(() => button('Try the January set').click());
    expect(loads).toEqual([{ ...today, ...RELEASE_SET }]);
    expect(line()).toBe(status === 'today' ? "This device is set to today's game." : 'This device is set to the January set.');
    await act(() => button('Back to today').click());
    expect(loads.slice(1)).toEqual([today]);
    expect(line()).toBe("This device is set to today's game.");

    // When the set already matches today, a different choice makes the next tap need a write.
    if (status === 'today') await act(chooseOther);
    const earlier = inForce();
    const message = line();
    // The same storage, still readable, that now refuses every write.
    const stored = localStorage;
    onTestFinished(() => void vi.unstubAllGlobals());
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => stored.getItem(key),
      setItem: () => {
        throw new Error('storage is full');
      },
    });
    await act(() => button('Try the January set').click());
    expect(loads).toHaveLength(2);
    expect(inForce()).toEqual(earlier);
    expect(line()).toBe(message);
    expect(document.querySelector('#dev-tabpanel [role="status"]')?.textContent).toContain('could not keep that change');
  });
});
