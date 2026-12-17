/**
 * The post-build bundle guard (scripts/build/bundle-guard.mjs) on made-up builds, and its
 * limit against Workbox's own default.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { pwaOptions } from '../../pwa.config.ts';
import { checkBundle, DEFAULT_LIMITS, FIREBASE_MODULE, WORKBOX_PRECACHE_LIMIT } from './bundle-guard.mjs';

const ENTRY = 'assets/index-a1.js';
const SHARED = 'assets/shared-b2.js';
const LAZY = 'assets/firebase-c3.js';

function build(overrides = {}) {
  const manifest = {
    'index.html': { file: ENTRY, src: 'index.html', isEntry: true, imports: ['_shared.js'], css: ['assets/index-d4.css'], dynamicImports: [FIREBASE_MODULE] },
    '_shared.js': { file: SHARED },
    [FIREBASE_MODULE]: { file: LAZY, src: FIREBASE_MODULE, isDynamicEntry: true, imports: ['index.html'] },
    ...overrides.manifest,
  };
  const sizes = { [ENTRY]: 1_700_000, [SHARED]: 20_000, [LAZY]: 210_000, 'assets/index-d4.css': 9_000, ...overrides.sizes };
  const sources = {
    [ENTRY]: ['../../src/main.ts', '../../node_modules/preact/dist/preact.module.js'],
    [SHARED]: ['../../src/save/sync.ts'],
    [LAZY]: ['../../node_modules/@firebase/auth/dist/esm/index.js', '../../node_modules/firebase/auth/dist/index.esm.js'],
    ...overrides.sources,
  };
  const precached = overrides.precached ?? [ENTRY, SHARED, LAZY, 'assets/index-d4.css'];
  return {
    manifest,
    sizeOf: (file) => sizes[file] ?? 0,
    sourcesOf: (file) => sources[file] ?? [],
    swText: `define(['./workbox'],function(){precacheAndRoute([${precached.map((url) => `{url:"${url}",revision:null}`).join(',')}])});`,
  };
}

describe('the bundle guard', () => {
  it('passes a build whose entry is small, precached and free of Firebase', () => {
    expect(checkBundle(build())).toEqual([]);
  });

  it('speaks up when the entry chunk passes its budget', () => {
    const problems = checkBundle(build({ sizes: { [ENTRY]: 2_000_000 } }));
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/past the 1,950,000-byte budget/);
  });

  it('flags a startup file over the precache limit, which Workbox would leave out', () => {
    const problems = checkBundle(build({ sizes: { [SHARED]: WORKBOX_PRECACHE_LIMIT + 1 } }));
    expect(problems.join('\n')).toMatch(/shared-b2\.js .*over the service worker's 2,097,152-byte precache limit/);
  });

  it('flags a startup file that is not precached', () => {
    const problems = checkBundle(build({ precached: [SHARED, LAZY] }));
    expect(problems.join('\n')).toMatch(/index-a1\.js loads at startup but is not in the service worker's precache/);
  });

  it('flags Firebase in the entry chunk or anything it imports statically', () => {
    const inEntry = checkBundle(build({ sources: { [SHARED]: ['../../node_modules/@firebase/firestore/dist/lite/index.browser.esm.js'] } }));
    expect(inEntry.join('\n')).toMatch(/shared-b2\.js loads at startup and contains Firebase/);
  });

  it('flags the Firebase module imported statically', () => {
    const problems = checkBundle(build({
      manifest: {
        'index.html': { file: ENTRY, src: 'index.html', isEntry: true, imports: ['_shared.js', FIREBASE_MODULE] },
        [FIREBASE_MODULE]: { file: LAZY, src: FIREBASE_MODULE, imports: [] },
      },
    }));
    expect(problems.join('\n')).toMatch(/not loaded lazily/);
    expect(problems.join('\n')).toMatch(/imported statically from the entry chunk/);
    expect(problems.join('\n')).toMatch(/firebase-c3\.js loads at startup and contains Firebase/);
  });

  it('notices when the Firebase module is missing from the build', () => {
    const manifest = { ...build().manifest };
    delete manifest[FIREBASE_MODULE];
    expect(checkBundle({ ...build(), manifest }).join('\n')).toMatch(/is not in the build manifest/);
  });

  it('uses the precache limit Workbox itself applies, which the PWA config leaves alone', () => {
    const schema = JSON.parse(readFileSync(new URL('../../node_modules/workbox-build/build/schema/GenerateSWOptions.json', import.meta.url), 'utf8'));
    expect(JSON.stringify(schema)).toContain(`"default":${WORKBOX_PRECACHE_LIMIT}`);
    expect(WORKBOX_PRECACHE_LIMIT).toBe(2_097_152);
    expect(DEFAULT_LIMITS.precacheBytes).toBe(WORKBOX_PRECACHE_LIMIT);
    expect(DEFAULT_LIMITS.entryBudgetBytes).toBeLessThan(WORKBOX_PRECACHE_LIMIT);
    expect(pwaOptions.workbox.maximumFileSizeToCacheInBytes).toBeUndefined();
  });
});
