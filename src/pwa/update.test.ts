import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RegisterSWOptions } from 'virtual:pwa-register';

vi.mock('virtual:pwa-register', () => ({ registerSW: vi.fn(() => async () => {}) }));

/** A fresh copy of the module, so each test starts with no worker and no update. */
async function loadUpdates() {
  vi.resetModules();
  return import('./update');
}

class FakePage extends EventTarget {
  visibilityState: DocumentVisibilityState = 'visible';
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function waitingUpdate() {
  const flow = await loadUpdates();
  const reload = vi.fn<() => void>();
  const activate = vi.fn(async () => {});
  let options: RegisterSWOptions = {};
  flow.startUpdates((given) => {
    options = given ?? {};
    return activate;
  }, new FakePage(), reload);
  const check = vi.fn<Parameters<typeof flow.setBeforeUpdate>[0]>(async () => ({ ok: true }));
  flow.setBeforeUpdate(check);
  options.onNeedRefresh?.();
  return { ...flow, activate, check, reload, switched: () => options.onNeedReload?.() };
}

describe('the update flow', () => {
  it('waits for the player: nothing applies until a new version is ready', async () => {
    const { applyUpdate, startUpdates, setBeforeUpdate, updateReady } = await loadUpdates();
    const activate = vi.fn(async () => {});
    const reload = vi.fn();
    let options: RegisterSWOptions = {};
    startUpdates((given) => {
      options = given ?? {};
      return activate;
    }, new FakePage(), reload);

    expect(await applyUpdate()).toEqual({ status: 'idle' });
    expect(activate).not.toHaveBeenCalled();
    expect(updateReady.value).toBe(false);

    options.onNeedRefresh?.();
    expect(updateReady.value).toBe(true);
    expect(activate).not.toHaveBeenCalled();

    expect(await applyUpdate()).toEqual({ status: 'blocked', reason: 'opening' });
    setBeforeUpdate(async () => ({ ok: true }));
    const pending = applyUpdate();
    await vi.waitFor(() => expect(activate).toHaveBeenCalledOnce());
    expect(reload).not.toHaveBeenCalled();
    options.onNeedReload?.();
    expect(await pending).toEqual({ status: 'applied' });
    expect(reload).toHaveBeenCalledOnce();
    expect(updateReady.value).toBe(false);
  });

  it('confirms storage before activation and again just before actually leaving', async () => {
    const { applyUpdate, check, activate, reload, switched } = await waitingUpdate();
    let finishSave!: () => void;
    check.mockImplementationOnce(() => new Promise((resolve) => {
      finishSave = () => resolve({ ok: true });
    }));
    const pending = applyUpdate();
    expect(await applyUpdate()).toEqual({ status: 'idle' });
    expect(activate).not.toHaveBeenCalled();
    finishSave();
    await vi.waitFor(() => expect(activate).toHaveBeenCalledOnce());
    expect(check).toHaveBeenCalledOnce();
    expect(reload).not.toHaveBeenCalled();
    switched();
    expect(await pending).toEqual({ status: 'applied' });
    expect(check).toHaveBeenCalledTimes(2);
    expect(check).toHaveBeenCalledBefore(reload);
    expect(reload).toHaveBeenCalledOnce();
  });

  it.each(['opening', 'unavailable', 'failed', 'newer'] as const)('keeps the current page and waiting version when storage reports %s', async (reason) => {
    const { applyUpdate, check, activate, reload, updateReady } = await waitingUpdate();
    check.mockResolvedValueOnce({ ok: false, reason });
    expect(await applyUpdate()).toEqual({ status: 'blocked', reason });
    expect(updateReady.value).toBe(true);
    expect(activate).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });

  it('keeps the page when the storage check rejects', async () => {
    const { applyUpdate, check, activate, reload } = await waitingUpdate();
    check.mockRejectedValueOnce(new Error('Storage is unavailable'));
    expect(await applyUpdate()).toEqual({ status: 'blocked', reason: 'failed' });
    expect(activate).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });

  it('a late save after timeout never starts activation on its own', async () => {
    const { applyUpdate, BEFORE_UPDATE_TIMEOUT_MS, check, activate, reload } = await waitingUpdate();
    vi.useFakeTimers();
    let finish!: () => void;
    check.mockImplementationOnce(() => new Promise((resolve) => { finish = () => resolve({ ok: true }); }));
    const pending = applyUpdate();
    expect(check).toHaveBeenCalledWith(BEFORE_UPDATE_TIMEOUT_MS);
    await vi.advanceTimersByTimeAsync(BEFORE_UPDATE_TIMEOUT_MS);
    expect(await pending).toEqual({ status: 'blocked', reason: 'timeout' });
    finish();
    await vi.advanceTimersByTimeAsync(1);
    expect(activate).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });

  it('a new change during activation can pause reload, then retry without activating twice', async () => {
    const { applyUpdate, activate, check, reload, switched, updateReady } = await waitingUpdate();
    const pending = applyUpdate();
    await vi.waitFor(() => expect(activate).toHaveBeenCalledOnce());
    check.mockResolvedValueOnce({ ok: false, reason: 'unavailable' });
    switched();
    expect(await pending).toEqual({ status: 'blocked', reason: 'unavailable' });
    expect(reload).not.toHaveBeenCalled();
    expect(updateReady.value).toBe(true);
    expect(await applyUpdate()).toEqual({ status: 'applied' });
    expect(activate).toHaveBeenCalledOnce();
    expect(reload).toHaveBeenCalledOnce();
  });

  it('another tab switching workers does not reload this tab', async () => {
    const { applyUpdate, activate, check, reload, switched } = await waitingUpdate();
    switched();
    expect(reload).not.toHaveBeenCalled();
    expect(check).not.toHaveBeenCalled();
    expect(await applyUpdate()).toEqual({ status: 'applied' });
    expect(activate).not.toHaveBeenCalled();
    expect(reload).toHaveBeenCalledOnce();
  });

  it('a late worker notification after timeout waits for a fresh choice', async () => {
    const { applyUpdate, ACTIVATION_TIMEOUT_MS, activate, reload, switched } = await waitingUpdate();
    vi.useFakeTimers();
    const pending = applyUpdate();
    await vi.advanceTimersByTimeAsync(ACTIVATION_TIMEOUT_MS);
    expect(await pending).toEqual({ status: 'blocked', reason: 'update' });
    switched();
    await vi.advanceTimersByTimeAsync(1);
    expect(reload).not.toHaveBeenCalled();
    expect(await applyUpdate()).toEqual({ status: 'applied' });
    expect(activate).toHaveBeenCalledOnce();
    expect(reload).toHaveBeenCalledOnce();
  });

  it('does nothing in dev builds', async () => {
    const { registerServiceWorker } = await loadUpdates();
    const { registerSW } = await import('virtual:pwa-register');
    registerServiceWorker();
    await Promise.resolve();
    expect(vi.mocked(registerSW)).not.toHaveBeenCalled();
  });

  it('registers once in production builds', async () => {
    vi.stubEnv('DEV', false);
    const { registerServiceWorker } = await loadUpdates();
    const { registerSW } = await import('virtual:pwa-register');
    registerServiceWorker();
    registerServiceWorker();
    await vi.waitFor(() => expect(vi.mocked(registerSW)).toHaveBeenCalledOnce());
  });
});

describe('checkWhenVisible', () => {
  it('asks for a new version when the game comes back into view, at most hourly', async () => {
    const { UPDATE_CHECK_INTERVAL_MS, checkWhenVisible } = await loadUpdates();
    let clock = 0;
    const registration = { update: vi.fn(async () => {}) };
    const page = new FakePage();
    checkWhenVisible(registration, page, () => clock);

    page.dispatchEvent(new Event('visibilitychange'));
    expect(registration.update, 'the browser checked when the page opened').not.toHaveBeenCalled();

    clock += UPDATE_CHECK_INTERVAL_MS;
    page.visibilityState = 'hidden';
    page.dispatchEvent(new Event('visibilitychange'));
    expect(registration.update, 'nothing happens while hidden').not.toHaveBeenCalled();

    page.visibilityState = 'visible';
    page.dispatchEvent(new Event('visibilitychange'));
    expect(registration.update).toHaveBeenCalledOnce();

    page.dispatchEvent(new Event('visibilitychange'));
    expect(registration.update, 'not again within the hour').toHaveBeenCalledOnce();
  });

  it('stays quiet when the check cannot reach the server', async () => {
    const { UPDATE_CHECK_INTERVAL_MS, checkWhenVisible } = await loadUpdates();
    let clock = 0;
    const registration = { update: vi.fn(() => Promise.reject(new TypeError('offline'))) };
    const page = new FakePage();
    checkWhenVisible(registration, page, () => clock);
    clock += UPDATE_CHECK_INTERVAL_MS;
    page.dispatchEvent(new Event('visibilitychange'));
    await Promise.resolve();
    expect(registration.update).toHaveBeenCalledOnce();
  });
});
