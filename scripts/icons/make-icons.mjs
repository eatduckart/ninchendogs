/**
 * Renders the app icons from the hand-written public/icons/icon.svg. Run it after editing
 * the SVG (the PNGs are committed):
 *
 *   node scripts/icons/make-icons.mjs
 *
 * - icon-<size>.png ("any"): the SVG as drawn, with transparent rounded corners.
 * - icon-maskable-<size>.png: an opaque full-bleed square with the mark inside the
 *   centred circle every launcher mask keeps.
 * - apple-touch-icon.png: an opaque full-bleed square, because iOS rounds the corners
 *   itself and turns transparent pixels black.
 */
import { readFile, writeFile } from 'node:fs/promises';
import sharp from 'sharp';

const ICONS_DIR = new URL('../../public/icons/', import.meta.url);
/** The rounded square's fill in icon.svg; full-bleed icons carry it out to the edges. */
const BACKGROUND = '#8B5A2B';
/** The maskable safe zone: a centred circle 80% of the icon's width. */
const SAFE_ZONE = 0.8;
/** icon.svg's width and height in CSS px, which sharp renders at 72 dpi. */
const SVG_SIZE = 512;

const svg = await readFile(new URL('icon.svg', ICONS_DIR));
if (!svg.toString('utf8').includes(`fill="${BACKGROUND}"`)) {
  throw new Error(`icon.svg no longer uses ${BACKGROUND}; update BACKGROUND here to match it.`);
}

/** The SVG rasterised directly at `size` px, so edges stay crisp at every size. */
function render(size) {
  return sharp(svg, { density: (72 * size) / SVG_SIZE })
    .resize(size, size)
    .png({ compressionLevel: 9 })
    .toBuffer();
}

/** An opaque `size` px square of the background with the icon centred at `scale` of its width. */
async function fullBleed(size, scale) {
  const layered = await sharp({ create: { width: size, height: size, channels: 4, background: BACKGROUND } })
    .composite([{ input: await render(Math.round(size * scale)), gravity: 'centre' }])
    .png()
    .toBuffer();
  return sharp(layered).flatten({ background: BACKGROUND }).png({ compressionLevel: 9 }).toBuffer();
}

const OUTPUTS = [
  ['icon-192.png', () => render(192)],
  ['icon-512.png', () => render(512)],
  ['icon-maskable-192.png', () => fullBleed(192, SAFE_ZONE)],
  ['icon-maskable-512.png', () => fullBleed(512, SAFE_ZONE)],
  ['apple-touch-icon.png', () => fullBleed(180, 1)],
];

for (const [name, make] of OUTPUTS) {
  await writeFile(new URL(name, ICONS_DIR), await make());
  console.log(`Wrote public/icons/${name}`);
}
