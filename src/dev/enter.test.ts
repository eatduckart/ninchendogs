// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { gatesEverChosen, setGateOverride } from '../config/gates';
import { enterDevMode, type DevEntry } from './enter';
import { entries } from './log';
import { stateOfDevice } from './tabs/GatesTab';
import { useSetDefaults } from './setFixtures';

const LIVE = 'ninchendogs.com', TRIAL = 'ninchendogs--next-1a2b3c4d.web.app';

function entry(over: { hostname?: string; plays?: boolean; kept?: boolean | Promise<boolean>; stillOn?: () => boolean } = {}) {
  return {
    hostname: over.hostname ?? TRIAL,
    hooks: { playsChoices: () => over.plays ?? false, saveKept: vi.fn(async () => over.kept ?? true) },
    stillOn: over.stillOn ?? (() => true), reload: vi.fn<() => void>(), open: vi.fn<() => void>(),
  } satisfies DevEntry;
}

beforeEach(() => {
  localStorage.clear();
  useSetDefaults({});
});

describe('entering dev mode by the version taps', () => {
  it('opens the tools at once when the home on screen already plays this device’s choices', async () => {
    setGateOverride('home.room', 'wider');
    const taps = entry({ plays: true });
    void enterDevMode(taps);
    expect(taps.open).toHaveBeenCalledOnce();
    expect(taps.hooks.saveKept).not.toHaveBeenCalled();
    expect(taps.reload).not.toHaveBeenCalled();
  });

  it('loads a device with other choices again once the save is on it', async () => {
    setGateOverride('home.room', 'wider');
    let settle!: (kept: boolean) => void;
    const taps = entry({ hostname: LIVE, kept: new Promise((resolve) => { settle = resolve; }) });
    const done = enterDevMode(taps);
    await Promise.resolve();
    expect(taps.reload).not.toHaveBeenCalled();
    settle(true);
    await done;
    expect(taps.reload).toHaveBeenCalledOnce();
    expect(taps.open).not.toHaveBeenCalled();
  });

  it.each([
    ['earlier choices on the family site', LIVE, true],
    ['a first entry on the test address', TRIAL, false],
  ])('stays on the page and opens the tools while the save is not on the device: %s', async (_, hostname, chosen) => {
    if (chosen) setGateOverride('home.room', 'wider');
    const taps = entry({ hostname, kept: false });
    await enterDevMode(taps);
    expect(taps.reload).not.toHaveBeenCalled();
    expect(taps.open).toHaveBeenCalledOnce();
    // The choices stay for the next load, and the log says why there was none.
    expect(gatesEverChosen()).toBe(true);
    if (!chosen) expect(stateOfDevice()).toBe('set');
    expect(entries().at(-1)?.message).toContain('not on this device');
  });

  it.each([true, false])('does neither when dev mode went off meanwhile (kept: %s)', async (kept) => {
    const taps = entry({ kept, stillOn: () => false });
    await enterDevMode(taps);
    expect(taps.reload).not.toHaveBeenCalled();
    expect(taps.open).not.toHaveBeenCalled();
  });
});
