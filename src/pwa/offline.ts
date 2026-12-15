/**
 * Keeps the files the home needs (every dog's model and mark, the sofa, the decoder, the music) for offline play
 * from the very first visit. The service worker caches them as they are fetched, but only once it
 * controls the page, which is never true on a first visit; this puts them in the same caches
 * itself. Music in particular is only ever asked for in byte ranges, which a cache cannot store,
 * so its whole file is kept here for the service worker to cut ranges from.
 */

/** The service worker's runtime cache for each path; pwa.config.ts must agree (its test checks). */
export const OFFLINE_CACHES: readonly { readonly prefix: string; readonly cache: string }[] = [
  { prefix: '/dogs/', cache: 'dogs-v1' },
  { prefix: '/props/', cache: 'props-v1' },
  { prefix: '/audio/', cache: 'audio-v1' },
  { prefix: '/decoders/', cache: 'decoders-v1' },
];

/**
 * Stores each same-origin URL in the cache the service worker uses for its path, unless it is
 * there already, and then lets go of older versions of that file (the same path with another
 * `?v=`), which nothing asks for again. The browser's HTTP cache usually answers, so nothing
 * downloads twice. Never rejects: a file that cannot be kept now is simply kept later.
 */
export async function keepForOffline(urls: readonly string[]): Promise<void> {
  const storage = globalThis.caches as CacheStorage | undefined;
  if (!storage || typeof location === 'undefined') return;
  await Promise.all(urls.map(async (raw) => {
    try {
      const url = new URL(raw, location.href);
      const route = OFFLINE_CACHES.find((r) => url.pathname.startsWith(r.prefix));
      if (url.origin !== location.origin || !route) return;
      const cache = await storage.open(route.cache);
      if (!(await cache.match(url.href))) {
        // A plain request (no Range header) is answered whole, with a 200 the cache accepts.
        const response = await fetch(url.href);
        if (response.status !== 200) return;
        await cache.put(url.href, response);
      }
      await dropOlderVersions(cache, url);
    } catch {
      // Offline, or storage refused: the service worker keeps it on a later visit.
    }
  }));
}

/** Only once the current version is kept, so an offline visit always has one to use. */
async function dropOlderVersions(cache: Cache, kept: URL): Promise<void> {
  for (const request of await cache.keys()) {
    const cached = new URL(request.url);
    if (cached.pathname === kept.pathname && cached.href !== kept.href) await cache.delete(request);
  }
}
