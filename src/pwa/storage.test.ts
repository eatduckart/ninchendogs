import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearCaches, requestPersistentStorage, serviceWorkerInfo } from './storage';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('requestPersistentStorage', () => {
  it('is false where the browser cannot keep storage', async () => {
    vi.stubGlobal('navigator', {});
    await expect(requestPersistentStorage()).resolves.toBe(false);
    vi.stubGlobal('navigator', undefined);
    await expect(requestPersistentStorage()).resolves.toBe(false);
  });

  it('does not ask again when storage is already kept', async () => {
    const persist = vi.fn(async () => true);
    vi.stubGlobal('navigator', { storage: { persisted: async () => true, persist } });
    await expect(requestPersistentStorage()).resolves.toBe(true);
    expect(persist).not.toHaveBeenCalled();
  });

  it("asks and reports the browser's answer", async () => {
    vi.stubGlobal('navigator', { storage: { persisted: async () => false, persist: async () => true } });
    await expect(requestPersistentStorage()).resolves.toBe(true);
    vi.stubGlobal('navigator', { storage: { persisted: async () => false, persist: async () => false } });
    await expect(requestPersistentStorage()).resolves.toBe(false);
  });

  it('never rejects', async () => {
    vi.stubGlobal('navigator', {
      storage: {
        persisted: async () => false,
        persist: async () => {
          throw new DOMException('Not allowed here.', 'SecurityError');
        },
      },
    });
    await expect(requestPersistentStorage()).resolves.toBe(false);
  });
});

describe('clearCaches', () => {
  it('deletes every cache the site holds', async () => {
    const remove = vi.fn(async (_name: string) => true);
    vi.stubGlobal('caches', { keys: async () => ['workbox-precache-v2', 'dogs-v1', 'audio-v1'], delete: remove });
    await clearCaches();
    expect(remove.mock.calls.map(([name]) => name)).toEqual(['workbox-precache-v2', 'dogs-v1', 'audio-v1']);
  });

  it('does nothing where Cache Storage is missing', async () => {
    vi.stubGlobal('caches', undefined);
    await expect(clearCaches()).resolves.toBeUndefined();
  });
});

describe('serviceWorkerInfo', () => {
  const scope = 'https://ninchendogs.com/';

  function stubWorkers(registration: unknown, controller: unknown = {}): void {
    vi.stubGlobal('navigator', { serviceWorker: { controller, getRegistration: async () => registration } });
  }

  it('reports a browser without service workers', async () => {
    vi.stubGlobal('navigator', {});
    await expect(serviceWorkerInfo()).resolves.toEqual({ state: 'unsupported', scope: null });
  });

  it('reports a page with no worker yet', async () => {
    stubWorkers(undefined, null);
    await expect(serviceWorkerInfo()).resolves.toEqual({ state: 'not registered', scope: null });
  });

  it('describes the active worker and whether it controls the page', async () => {
    const registration = { installing: null, waiting: null, active: { state: 'activated' }, scope };
    stubWorkers(registration);
    await expect(serviceWorkerInfo()).resolves.toEqual({ state: 'activated', scope });
    stubWorkers(registration, null);
    await expect(serviceWorkerInfo()).resolves.toEqual({ state: 'activated, not controlling this page yet', scope });
  });

  it('mentions an update that is downloading or waiting', async () => {
    stubWorkers({ installing: {}, waiting: null, active: { state: 'activated' }, scope });
    await expect(serviceWorkerInfo()).resolves.toEqual({ state: 'installing', scope });
    stubWorkers({ installing: null, waiting: {}, active: { state: 'activated' }, scope });
    await expect(serviceWorkerInfo()).resolves.toEqual({ state: 'update waiting', scope });
  });

  it('never rejects', async () => {
    vi.stubGlobal('navigator', {
      serviceWorker: {
        controller: null,
        getRegistration: async () => {
          throw new DOMException('Not allowed here.', 'SecurityError');
        },
      },
    });
    await expect(serviceWorkerInfo()).resolves.toEqual({ state: 'unavailable', scope: null });
  });
});
