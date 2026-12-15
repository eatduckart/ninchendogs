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
});

describe('the update flow', () => {
  it('waits for the player: nothing applies until a new version is ready', async () => {
    const { applyUpdate, startUpdates, updateReady } = await loadUpdates();
    const activate = vi.fn(async () => {});
    let options: RegisterSWOptions = {};
    startUpdates((given) => {
      options = given ?? {};
      return activate;
    }, new FakePage());

    applyUpdate();
    expect(activate).not.toHaveBeenCalled();
    expect(updateReady.value).toBe(false);

    options.onNeedRefresh?.();
    expect(updateReady.value).toBe(true);
    expect(activate).not.toHaveBeenCalled();

    applyUpdate();
    await vi.waitFor(() => expect(activate).toHaveBeenCalledOnce());
  });

  it('writes the save before the page reloads into the new version', async () => {
    const { applyUpdate, setBeforeUpdate, startUpdates } = await loadUpdates();
    const order: string[] = [];
    let finishSave = (): void => undefined;
    const activate = vi.fn(async () => {
      order.push('activate');
    });
    let options: RegisterSWOptions = {};
    startUpdates((given) => {
      options = given ?? {};
      return activate;
    }, new FakePage());
    setBeforeUpdate(() => new Promise<void>((resolve) => {
      finishSave = () => {
        order.push('saved');
        resolve();
      };
    }));
    options.onNeedRefresh?.();
    applyUpdate();
    await Promise.resolve();
    expect(activate).not.toHaveBeenCalled();
    finishSave();
    await vi.waitFor(() => expect(order).toEqual(['saved', 'activate']));
  });

  it('applies the update after a short wait even when the save never settles', async () => {
    vi.useFakeTimers();
    try {
      const { applyUpdate, BEFORE_UPDATE_TIMEOUT_MS, setBeforeUpdate, startUpdates } = await loadUpdates();
      const activate = vi.fn(async () => {});
      let options: RegisterSWOptions = {};
      startUpdates((given) => {
        options = given ?? {};
        return activate;
      }, new FakePage());
      setBeforeUpdate(() => new Promise(() => undefined));
      options.onNeedRefresh?.();
      applyUpdate();
      await vi.advanceTimersByTimeAsync(BEFORE_UPDATE_TIMEOUT_MS - 1);
      expect(activate).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(activate).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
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
