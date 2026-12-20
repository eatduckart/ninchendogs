/**
 * The service worker installs every required home asset before a new version can take
 * over, even when the last tab closes. This first-visit warmup covers only optional
 * development packs and whole music files for the worker to cut byte ranges from.
 */

const MUSIC_CACHE = { prefix: '/audio/', cache: 'audio-v1' } as const;

/** The service worker's runtime cache for each path; pwa.config.ts must agree (its test checks). */
export const OFFLINE_CACHES: readonly { readonly prefix: string; readonly cache: string }[] = [
  { prefix: '/dogs/', cache: 'dogs-v1' },
  MUSIC_CACHE,
];

/**
 * Hand whole tracks to the active worker. Workbox keeps the message alive while writing
 * its bounded audio cache, even if the player reloads or closes this page. On a first
 * visit the worker can be ready before it controls the current page.
 */
async function requestMusic(urlsToCache: string[]): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const workers = globalThis.navigator?.serviceWorker;
    if (!workers) return false;
    // A browser can expose the API and still decline registration. In that case
    // ready may never settle. Give the page a chance to keep its own copy.
    const registration = await Promise.race([
      workers.ready,
      new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), 15_000); }),
    ]);
    if (!registration?.active) return false;
    registration.active.postMessage({ type: 'CACHE_URLS', payload: { urlsToCache } });
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/** Optional packs and the fallback for music when a worker is unavailable. */
async function keepOnPage(url: URL, name: string): Promise<void> {
  try {
    const storage = globalThis.caches as CacheStorage | undefined;
    if (!storage) return;
    const cache = await storage.open(name);
    if (!(await cache.match(url.href))) {
      // A plain request (no Range header) is answered whole, with a 200 the cache accepts.
      const response = await fetch(url.href);
      if (response.status !== 200) return;
      await cache.put(url.href, response);
    }
    await dropOlderVersions(cache, url);
  } catch {
    // Offline, or storage refused. Another visit can try again.
  }
}

/** Schedule optional files after the home opens. Neither care nor saves wait for them. */
export async function keepForOffline(urls: readonly string[]): Promise<void> {
  if (typeof location === 'undefined') return;
  const music: URL[] = [];
  const pending: Promise<void>[] = [];
  for (const raw of urls) {
    try {
      const url = new URL(raw, location.href);
      if (url.origin !== location.origin || url.username || url.password) continue;
      const route = OFFLINE_CACHES.find((r) => url.pathname.startsWith(r.prefix));
      if (!route) continue;
      if (route === MUSIC_CACHE) music.push(url);
      else pending.push(keepOnPage(url, route.cache));
    } catch {
      // Skip an unavailable optional URL without delaying the rest.
    }
  }
  if (music.length && globalThis.navigator?.onLine !== false) {
    const handedOff = import.meta.env.PROD && await requestMusic(music.map((url) => url.href));
    if (!handedOff) pending.push(...music.map((url) => keepOnPage(url, MUSIC_CACHE.cache)));
  }
  await Promise.all(pending);
}

/** Only once the current version is kept, so an offline visit always has one to use. */
async function dropOlderVersions(cache: Cache, kept: URL): Promise<void> {
  for (const request of await cache.keys()) {
    const cached = new URL(request.url);
    if (cached.pathname === kept.pathname && cached.href !== kept.href) await cache.delete(request);
  }
}
