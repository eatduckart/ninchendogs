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
  vi.unstubAllGlobals();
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
  return { ...flow, activate, check, reload, switched: () => options.onNeedReload?.(),
    registered: (registration: ServiceWorkerRegistration) => options.onRegisteredSW?.('/sw.js', registration) };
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

  describe('on a page no worker looks after, as on a very first visit', () => {
    /** The worker that waits. The page has no worker to change, so no change is ever announced. */
    class FakeWorker extends EventTarget {
      state: ServiceWorkerState = 'installed';
      to(state: ServiceWorkerState) {
        this.state = state;
        this.dispatchEvent(new Event('statechange'));
      }
    }
    async function firstVisit() {
      const flow = await waitingUpdate();
      const worker = new FakeWorker(), earlier = new FakeWorker();
      // The version this page came with is active while the newer one waits.
      earlier.state = 'activated';
      const registration = { waiting: worker as FakeWorker | null, active: earlier, update: async () => {} };
      flow.registered(registration as unknown as ServiceWorkerRegistration);
      return { ...flow, worker, registration };
    }

    it('reloads once the new version is in place, after the save is confirmed again', async () => {
      const { applyUpdate, activate, check, reload, updateReady, worker } = await firstVisit();
      const pending = applyUpdate();
      await vi.waitFor(() => expect(activate).toHaveBeenCalledOnce());
      worker.to('activating');
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(reload).not.toHaveBeenCalled();
      worker.to('activated');
      expect(await pending).toEqual({ status: 'applied' });
      expect(check).toHaveBeenCalledTimes(2);
      expect(reload).toHaveBeenCalledOnce();
      expect(updateReady.value).toBe(false);
      expect(await applyUpdate()).toEqual({ status: 'idle' });
      expect(reload).toHaveBeenCalledOnce();
    });

    it('stays while the visit is not saved, then goes at the next tap without activating twice', async () => {
      const { applyUpdate, activate, check, reload, worker } = await firstVisit();
      check.mockResolvedValueOnce({ ok: false, reason: 'unavailable' });
      expect(await applyUpdate()).toEqual({ status: 'blocked', reason: 'unavailable' });
      expect(activate).not.toHaveBeenCalled();
      const pending = applyUpdate();
      await vi.waitFor(() => expect(activate).toHaveBeenCalledOnce());
      check.mockResolvedValueOnce({ ok: false, reason: 'failed' });
      worker.to('activated');
      expect(await pending).toEqual({ status: 'blocked', reason: 'failed' });
      expect(reload).not.toHaveBeenCalled();
      expect(await applyUpdate()).toEqual({ status: 'applied' });
      expect(activate).toHaveBeenCalledOnce();
      expect(reload).toHaveBeenCalledOnce();
    });

    it('reloads at the tap when the browser or another tab has already put the new version in place', async () => {
      const { applyUpdate, activate, reload, registration, worker } = await firstVisit();
      registration.active = worker;
      registration.waiting = null;
      worker.to('activated');
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(reload).not.toHaveBeenCalled();
      expect(await applyUpdate()).toEqual({ status: 'applied' });
      expect(activate).not.toHaveBeenCalled();
      expect(reload).toHaveBeenCalledOnce();
    });

    it('a version that comes into place after the wait never reloads by itself', async () => {
      const { applyUpdate, ACTIVATION_TIMEOUT_MS, activate, reload, registration, worker } = await firstVisit();
      vi.useFakeTimers();
      const pending = applyUpdate();
      await vi.advanceTimersByTimeAsync(ACTIVATION_TIMEOUT_MS);
      expect(await pending).toEqual({ status: 'blocked', reason: 'update' });
      registration.active = worker;
      registration.waiting = null;
      worker.to('activated');
      await vi.advanceTimersByTimeAsync(1);
      expect(reload).not.toHaveBeenCalled();
      expect(await applyUpdate()).toEqual({ status: 'applied' });
      expect(activate).toHaveBeenCalledOnce();
      expect(reload).toHaveBeenCalledOnce();
    });
  });

  it('a page with a worker still waits for the change of worker itself', async () => {
    vi.stubGlobal('navigator', { serviceWorker: { controller: {} } });
    const { applyUpdate, activate, registered, reload, switched } = await waitingUpdate();
    const worker = Object.assign(new EventTarget(), { state: 'installed' });
    registered({ waiting: worker, active: null, update: async () => {} } as unknown as ServiceWorkerRegistration);
    const pending = applyUpdate();
    await vi.waitFor(() => expect(activate).toHaveBeenCalledOnce());
    worker.state = 'activated';
    worker.dispatchEvent(new Event('statechange'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(reload).not.toHaveBeenCalled();
    switched();
    expect(await pending).toEqual({ status: 'applied' });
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
