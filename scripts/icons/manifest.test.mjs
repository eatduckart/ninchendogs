/**
 * The install files: web app manifest, icons (rendered by make-icons.mjs) and robots.txt.
 */
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const ROOT = new URL('../../', import.meta.url);
const PUBLIC = new URL('public/', ROOT);

/** A file served at a site path such as "/icons/icon-192.png". */
function served(path) {
  return new URL(path.replace(/^\//, ''), PUBLIC);
}

/** Width, height and colour type from a PNG's IHDR chunk; colour type 2 is RGB with no alpha. */
function pngHeader(bytes) {
  expect(bytes.subarray(0, 8).toString('hex'), 'PNG signature').toBe('89504e470d0a1a0a');
  expect(bytes.toString('latin1', 12, 16), 'first chunk').toBe('IHDR');
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20), colourType: bytes[25] };
}

const manifest = JSON.parse(readFileSync(served('/manifest.webmanifest'), 'utf8'));

describe('web app manifest', () => {
  it('installs as ninchendogs, standalone and portrait, at the site root', () => {
    expect(manifest).toMatchObject({
      id: '/',
      name: 'ninchendogs',
      short_name: 'ninchendogs',
      start_url: '/',
      scope: '/',
      display: 'standalone',
      orientation: 'portrait',
      background_color: '#FBF5EA',
      theme_color: '#FBF5EA',
    });
  });

  it('offers 192 and 512 px icons for both purposes, and an SVG', () => {
    for (const purpose of ['any', 'maskable']) {
      for (const sizes of ['192x192', '512x512']) {
        expect(manifest.icons).toContainEqual(expect.objectContaining({ type: 'image/png', purpose, sizes }));
      }
    }
    expect(manifest.icons).toContainEqual(expect.objectContaining({ type: 'image/svg+xml', sizes: 'any' }));
  });

  it('points every icon at a file of the stated size', () => {
    for (const icon of manifest.icons) {
      const file = served(icon.src);
      expect(existsSync(file), icon.src).toBe(true);
      if (icon.type === 'image/svg+xml') {
        const viewBox = /viewBox="0 0 (\d+) (\d+)"/.exec(readFileSync(file, 'utf8'));
        expect(viewBox?.[1], `${icon.src} is square`).toBe(viewBox?.[2]);
      } else {
        const { width, height } = pngHeader(readFileSync(file));
        expect(`${width}x${height}`, icon.src).toBe(icon.sizes);
      }
    }
  });

  it('makes maskable icons opaque, so every launcher shape is filled', () => {
    for (const icon of manifest.icons.filter((i) => i.purpose === 'maskable')) {
      expect(pngHeader(readFileSync(served(icon.src))).colourType, icon.src).toBe(2);
    }
  });
});

describe('apple touch icon', () => {
  it('is an opaque 180 px square, because iOS turns transparent pixels black', () => {
    expect(pngHeader(readFileSync(served('/icons/apple-touch-icon.png')))).toEqual({
      width: 180,
      height: 180,
      colourType: 2,
    });
  });
});

describe('index.html', () => {
  it('links only to install files that exist', () => {
    const html = readFileSync(new URL('index.html', ROOT), 'utf8');
    const links = [...html.matchAll(/<link rel="(?:manifest|icon|apple-touch-icon)" href="([^"]+)"/g)].map((m) => m[1]);
    expect(links.length).toBeGreaterThanOrEqual(3);
    for (const href of links) expect(existsSync(served(href)), href).toBe(true);
  });
});

describe('robots.txt and noindex', () => {
  it('lets crawlers fetch pages, so they can see that nothing is to be indexed', () => {
    // A noindex directive has no effect on a page robots.txt blocks: the crawler never reads it.
    const lines = readFileSync(served('/robots.txt'), 'utf8').split(/\r?\n/).map((line) => line.trim());
    expect(lines).toContain('User-agent: *');
    expect(lines).not.toContain('Disallow: /');
  });

  it('marks the page noindex', () => {
    const html = readFileSync(new URL('index.html', ROOT), 'utf8');
    expect(html).toMatch(/<meta name="robots" content="noindex, ?nofollow"/);
  });
});
