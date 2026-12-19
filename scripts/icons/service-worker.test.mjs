/**
 * The service worker settings in pwa.config.ts. (This test lives beside the icon checks
 * because it needs Node and plain JS, outside the browser-typed src program.)
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { pwaOptions } from '../../pwa.config.ts';
import { DOG_PACKS } from '../../src/dogs/registry.ts';
import { MESHOPT_DECODER_URL } from '../../src/engine/loaders.ts';
import { OFFLINE_CACHES } from '../../src/pwa/offline.ts';
import { SOFA_MODEL } from '../../src/scenes/home/sofa.ts';

const ORIGIN = 'https://ninchendogs.com';
const { workbox } = pwaOptions;

/** The runtime route that would handle a GET for `path`, or undefined. */
function routeFor(path, sameOrigin = true) {
  const url = new URL(path, ORIGIN);
  return workbox.runtimeCaching.find((route) => route.urlPattern({ url, sameOrigin }));
}

describe('service worker config', () => {
  it('lets an update wait for the player', () => {
    expect(pwaOptions.registerType).toBe('prompt');
    expect(pwaOptions.injectRegister).toBe(false);
    expect(workbox.skipWaiting).toBeFalsy();
    expect(workbox.clientsClaim).toBeFalsy();
    expect(workbox.cleanupOutdatedCaches).toBe(true);
  });

  it('takes shell files from the glob and handles the home by exact versioned URLs', () => {
    expect(workbox.globPatterns).toEqual(['**/*.{js,css,html,woff2,svg,png,webmanifest}']);
    expect(workbox.globIgnores).toEqual(expect.arrayContaining(['dogs/**', 'props/**', 'audio/**', 'decoders/**']));
  });

  it('stages the playable roster with its marks, the sofa and the decoder before activation', () => {
    const urls = [
      ...DOG_PACKS.flatMap(({ model, mark }) => mark ? [model.url, mark.url] : [model.url]),
      SOFA_MODEL.url,
      MESHOPT_DECODER_URL,
    ];
    const expected = urls.map((url) => {
      const { pathname } = new URL(url, ORIGIN);
      const bytes = readFileSync(new URL(`../../public${pathname}`, import.meta.url));
      const digest = createHash('sha256').update(bytes).digest();
      expect(url).toBe(`${pathname}?v=${digest.toString('hex').slice(0, 12)}`);
      return { url, revision: null, integrity: `sha256-${digest.toString('base64')}` };
    });
    expect(workbox.additionalManifestEntries).toHaveLength(expected.length);
    expect(workbox.additionalManifestEntries).toEqual(expect.arrayContaining(expected));
  });

  it('leaves an oversized file out of the precache instead of failing the build', () => {
    expect(pwaOptions.showMaximumFileSizeToCacheInBytesWarning).toBe(true);
  });

  it("never answers Firebase Auth's reserved URLs with the app shell", () => {
    const denied = (path) => workbox.navigateFallbackDenylist.some((pattern) => pattern.test(path));
    expect(workbox.navigateFallback).toBe('/index.html');
    expect(denied('/__/auth/handler?apiKey=key&authType=signInViaRedirect')).toBe(true);
    expect(denied('/__/auth/iframe')).toBe(true);
    expect(denied('/__/firebase/init.json')).toBe(true);
    expect(denied('/')).toBe(false);
    expect(denied('/?dev=1')).toBe(false);
  });

  it('agrees with keepForOffline about which cache holds each path', () => {
    for (const { prefix, cache } of OFFLINE_CACHES) {
      expect(routeFor(`${prefix}example.bin`)?.options.cacheName).toBe(cache);
    }
  });

  it('keeps runtime fallbacks for requests outside the precache', () => {
    expect(routeFor('/dogs/pack/model.glb?v=1a2b3c')).toMatchObject({
      handler: 'CacheFirst',
      options: { cacheName: 'dogs-v1', cacheableResponse: { statuses: [200] }, expiration: { maxEntries: 20 } },
    });
    expect(routeFor('/dogs/pack/mark.webp?v=9f8e7d')).toMatchObject({ handler: 'CacheFirst', options: { cacheName: 'dogs-v1' } });
    expect(routeFor('/props/sofa.glb?v=6461079f49a1')).toMatchObject({
      handler: 'CacheFirst',
      options: { cacheName: 'props-v1', cacheableResponse: { statuses: [200] }, expiration: { maxEntries: 20 } },
    });
    expect(routeFor('/audio/home-morning.mp3')).toMatchObject({
      handler: 'CacheFirst',
      options: { cacheName: 'audio-v1', cacheableResponse: { statuses: [200] }, rangeRequests: true },
    });
    expect(routeFor('/decoders/draco_decoder_gltf.wasm')).toMatchObject({
      handler: 'CacheFirst',
      options: { cacheName: 'decoders-v1', cacheableResponse: { statuses: [200] } },
    });
    expect(routeFor('/assets/scene-Ab12Cd34.webp')).toMatchObject({
      handler: 'CacheFirst',
      options: { cacheName: 'assets-v1', cacheableResponse: { statuses: [200] } },
    });
  });

  it('leaves other sites, Firebase URLs and look-alike paths to the network', () => {
    expect(routeFor('/dogs/pack/model.glb', false)).toBeUndefined();
    expect(routeFor('/__/firebase/init.json')).toBeUndefined();
    expect(routeFor('/__/auth/iframe')).toBeUndefined();
    expect(routeFor('/__/auth/handler')).toBeUndefined();
    expect(routeFor('/hotdogs/menu.png')).toBeUndefined();
    expect(routeFor('/manifest.webmanifest')).toBeUndefined();
  });

  it('keeps every matcher working once its source is copied into the service worker', () => {
    // Workbox inlines each function's text; a matcher that used an outer variable would
    // throw there, so each one is rebuilt here from its text alone.
    for (const route of workbox.runtimeCaching) {
      const copied = new Function(`return (${route.urlPattern.toString()});`)();
      for (const path of ['/dogs/a.glb', '/props/a.glb', '/audio/a.mp3', '/decoders/a.wasm', '/assets/a.js', '/index.html']) {
        const request = { url: new URL(path, ORIGIN), sameOrigin: true };
        expect(copied(request), `${route.options.cacheName} on ${path}`).toBe(route.urlPattern(request));
      }
    }
  });
});
