/**
 * Storage tools for Settings and the dev panel. Each one is safe where the browser lacks
 * the feature.
 */

export interface ServiceWorkerInfo {
  /** A short developer-facing description, e.g. "activated" or "update waiting". */
  readonly state: string;
  readonly scope: string | null;
}

/** What the service worker for this page is doing, for the dev panel. Never rejects. */
export async function serviceWorkerInfo(): Promise<ServiceWorkerInfo> {
  const container = globalThis.navigator?.serviceWorker;
  if (!container) return { state: 'unsupported', scope: null };
  try {
    const registration = await container.getRegistration();
    if (!registration) return { state: 'not registered', scope: null };
    return { state: describeWorker(registration, container.controller !== null), scope: registration.scope };
  } catch {
    return { state: 'unavailable', scope: null };
  }
}

function describeWorker(registration: ServiceWorkerRegistration, controlling: boolean): string {
  if (registration.installing) return 'installing';
  if (registration.waiting) return 'update waiting';
  const active = registration.active;
  if (!active) return 'registered';
  // The very first visit runs without the worker; it takes over from the next page load.
  return controlling ? active.state : `${active.state}, not controlling this page yet`;
}

/**
 * Deletes every Cache Storage cache this site holds (shell, dogs, audio, decoders); the
 * next loads fetch fresh copies. Rejects only if the browser refuses a deletion.
 */
export async function clearCaches(): Promise<void> {
  const storage = globalThis.caches as CacheStorage | undefined;
  if (!storage) return;
  const names = await storage.keys();
  await Promise.all(names.map((name) => storage.delete(name)));
}

/**
 * Asks the browser to keep this site's storage (saves, cached dogs) when the device runs
 * low on space. Resolves true when storage is or becomes persistent; never rejects.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  const storage = globalThis.navigator?.storage as StorageManager | undefined;
  if (typeof storage?.persist !== 'function') return false;
  try {
    if (typeof storage.persisted === 'function' && (await storage.persisted())) return true;
    return await storage.persist();
  } catch {
    return false;
  }
}
