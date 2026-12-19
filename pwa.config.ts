import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { PluginOption } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import type { VitePWAOptions } from 'vite-plugin-pwa';
import { DOG_PACKS } from './src/dogs/registry.ts';

/**
 * These URLs already carry their revision. The full digest also checks the response at
 * install time, including a 200 HTML fallback or bytes from a different release.
 */
function homeAsset(path: string) {
  const pathname = path.split('?')[0];
  const bytes = readFileSync(new URL(`./public${pathname}`, import.meta.url));
  const digest = createHash('sha256').update(bytes).digest();
  const url = `${pathname}?v=${digest.toString('hex').slice(0, 12)}`;
  if (path.includes('?') && path !== url) throw new Error('An offline home file needs a matching version URL.');
  return { url, revision: null, integrity: `sha256-${digest.toString('base64')}` };
}

/**
 * Service worker and offline caching (workbox generateSW, registered from src/pwa).
 *
 * - Install stages the shell and the whole playable roster together. Workbox keeps prior
 *   revisions until activation, including if the download is interrupted. Music and
 *   optional assets use runtime caches.
 * - A new version downloads in the background and then waits (no skipWaiting or
 *   clientsClaim): the player applies it from the "update ready" prompt.
 * - Firebase Auth's reserved /__/ URLs always go to the network, never to the app shell.
 */
export const pwaOptions: Partial<VitePWAOptions> = {
  registerType: 'prompt',
  injectRegister: false,
  // public/manifest.webmanifest is written by hand.
  manifest: false,
  // A file over workbox's 2 MiB precache limit is left out with a build warning; by
  // default vite-plugin-pwa fails the whole build instead.
  showMaximumFileSizeToCacheInBytesWarning: true,
  workbox: {
    globPatterns: ['**/*.{js,css,html,woff2,svg,png,webmanifest}'],
    globIgnores: ['dogs/**', 'props/**', 'audio/**', 'decoders/**'],
    // Explicit entries allow the reviewed models without raising the shell's 2 MiB limit.
    additionalManifestEntries: [
      ...DOG_PACKS.flatMap(({ model, mark }) => mark ? [homeAsset(model.url), homeAsset(mark.url)] : [homeAsset(model.url)]),
      homeAsset('/props/sofa.glb'),
      homeAsset('/decoders/meshopt_decoder.js'),
    ],
    navigateFallback: '/index.html',
    navigateFallbackDenylist: [/^\/__\//],
    cleanupOutdatedCaches: true,
    // Workbox copies each urlPattern's source text into the service worker, so every
    // matcher is written out in full: a shared helper or outer variable would not exist there.
    runtimeCaching: [
      {
        urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith('/dogs/'),
        handler: 'CacheFirst',
        options: { cacheName: 'dogs-v1', cacheableResponse: { statuses: [200] }, expiration: { maxEntries: 20 } },
      },
      {
        urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith('/props/'),
        handler: 'CacheFirst',
        options: { cacheName: 'props-v1', cacheableResponse: { statuses: [200] }, expiration: { maxEntries: 20 } },
      },
      {
        urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith('/audio/'),
        handler: 'CacheFirst',
        // Media elements ask for byte ranges (206); those are cut from a cached whole file.
        options: {
          cacheName: 'audio-v1',
          cacheableResponse: { statuses: [200] },
          rangeRequests: true,
          expiration: { maxEntries: 40 },
        },
      },
      {
        urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith('/decoders/'),
        handler: 'CacheFirst',
        options: { cacheName: 'decoders-v1', cacheableResponse: { statuses: [200] }, expiration: { maxEntries: 20 } },
      },
      {
        // Content-hashed build files the precache leaves out: one over the size limit, or a
        // type it does not list (an imported image, say). Only reached when not precached.
        urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith('/assets/'),
        handler: 'CacheFirst',
        options: { cacheName: 'assets-v1', cacheableResponse: { statuses: [200] }, expiration: { maxEntries: 60 } },
      },
    ],
  },
};

export function pwaPlugin(): PluginOption {
  return VitePWA(pwaOptions);
}
