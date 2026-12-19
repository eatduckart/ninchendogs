/**
 * The parts of firebase.json that would fail quietly if they changed: nothing errors at deploy
 * time, but players would get the wrong file, a stale page, or a database in the wrong region.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

interface HeaderRule {
  readonly source: string;
  readonly headers: readonly { readonly key: string; readonly value: string }[];
}

interface FirebaseJson {
  readonly firestore: { readonly location: string };
  readonly hosting: { readonly rewrites?: readonly unknown[]; readonly headers: readonly HeaderRule[] };
}

const config = JSON.parse(readFileSync(new URL('../../firebase.json', import.meta.url), 'utf8')) as FirebaseJson;

const valuesOf = (key: string): Record<string, string> =>
  Object.fromEntries(config.hosting.headers.flatMap((rule) =>
    rule.headers.filter((h) => h.key === key).map((h) => [rule.source, h.value])));

const YEAR = 'public, max-age=31536000, immutable';

describe('firebase.json', () => {
  it('has no rewrites, so a missing model or sound is a 404 and never the page itself', () => {
    expect(config.hosting.rewrites ?? []).toEqual([]);
  });

  it('keeps Firestore in us-central1, the only place a first deploy may create it', () => {
    // firebase deploy creates a missing database, in nam5 unless a location is set.
    expect(config.firestore.location).toBe('us-central1');
  });

  it('revalidates the page and service worker, and keeps versioned files for a year', () => {
    expect(valuesOf('Cache-Control')).toEqual({
      '/': 'no-cache',
      '/@(index.html|sw.js|registerSW.js|manifest.webmanifest)': 'no-cache',
      '/assets/**': YEAR,
      '/@(dogs|audio|decoders)/**': YEAR,
      '/props/sofa.glb': YEAR,
    });
  });

  it('sends the security headers with every response', () => {
    expect(valuesOf('X-Content-Type-Options')).toEqual({ '**': 'nosniff' });
    expect(valuesOf('Referrer-Policy')).toEqual({ '**': 'strict-origin-when-cross-origin' });
    expect(valuesOf('Permissions-Policy')).toEqual({ '**': 'camera=(), geolocation=(), microphone=(self)' });
  });

  it('asks search engines not to index anything: every page, model, sound and icon', () => {
    expect(valuesOf('X-Robots-Tag')).toEqual({ '**': 'noindex, nofollow' });
  });

  it('never isolates the page from the sign-in popup (no Cross-Origin-Opener-Policy: same-origin)', () => {
    const coop = Object.values(valuesOf('Cross-Origin-Opener-Policy'));
    expect(coop.filter((value) => value.trim() === 'same-origin')).toEqual([]);
  });
});
