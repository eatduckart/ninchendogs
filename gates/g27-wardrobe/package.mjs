/** Assemble the held-back G27 stills and garment sketch for the review page. */
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { COLOURWAYS } from '../../scripts/assets/capture/outfit-preview.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const job = JSON.parse(await readFile(path.join(here, 'job.json'), 'utf8'));
const out = path.resolve(root, job.outDir);
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const names = {
  everyday: 'Everyday · mineral blue and oat',
  halloween: 'Halloween · cinnamon and honey',
  christmas: 'Christmas · evergreen and cream',
  winter: 'Winter · slate blue and ice blue',
};

// A flat garment sketch; the open front keeps the neck clear. Each colourway uses the
// same silhouette and a restrained rib stitch so the palette is comparable.
const pattern = 'M68 18 Q100 43 132 18 L146 35 Q132 48 149 63 L156 120 Q155 137 139 145 Q100 156 61 145 Q45 137 44 120 L51 63 Q68 48 54 35 Z';
const cards = Object.entries(COLOURWAYS).map(([season, { cloth, trim }], i) => {
  const x = 14 + 240 * (i % 2), y = 15 + 222 * Math.floor(i / 2);
  return `<g transform="translate(${x} ${y})">
    <rect x="0" y="0" width="232" height="210" rx="8" fill="#FFFDF8" stroke="#D8C8B0"/>
    <g transform="translate(16 12)">
      <path d="${pattern}" fill="${cloth}" stroke="#222233" stroke-width="2" stroke-linejoin="round"/>
      <clipPath id="shape-${season}"><path d="${pattern}"/></clipPath>
      <g clip-path="url(#shape-${season})" stroke="${trim}" stroke-opacity="0.42" stroke-width="2" fill="none">
        ${Array.from({ length: 12 }, (_, j) => `<path d="M${46 + 10 * j} 43 q4 7 0 14 t0 14 t0 14 t0 14 t0 14 t0 14 t0 14"/>`).join('')}
      </g>
      <path d="M68 18 Q100 43 132 18" stroke="${trim}" stroke-width="5" stroke-linecap="round" fill="none"/>
      <path d="M44 120 Q45 137 61 145 Q100 156 139 145 Q155 137 156 120" fill="none" stroke="${trim}" stroke-width="6" stroke-linecap="round"/>
    </g>
    <text x="14" y="180" font-size="14" font-weight="600" fill="#222233">${names[season].split(' · ')[0]}</text>
    <text x="14" y="197" font-size="11.5" fill="#5D586C">${names[season].split(' · ')[1]}</text>
  </g>`;
});
const sketch = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 500" width="1000" height="1000" role="img" aria-label="Flat sketch of an open-neck knit in four seasonal colours">
  <title>Open-neck knit, flat study</title><rect width="500" height="500" fill="#FBF5EA"/>
  <g font-family="Segoe UI, sans-serif">${cards.join('')}<text x="250" y="482" text-anchor="middle" font-size="13" fill="#5D586C">Flat sketch · open-neck knit · fit to be developed</text></g>
</svg>\n`;
await writeFile(path.join(out, 'knit-sketch.svg'), sketch);

const rows = [];
let setup;
for (const shot of job.shots) {
  const proof = JSON.parse(await readFile(path.join(out, `${shot.name}.json`), 'utf8'));
  const bytes = await readFile(path.join(out, proof.output.file));
  if (sha256(bytes) !== proof.output.sha256 || proof.still.eyesClosed) throw new Error(`Review still needs checking: ${shot.name}`);
  const modelHash = sha256(await readFile(path.join(root, proof.model.glb)));
  if (modelHash !== proof.model.renderedSha256 || modelHash !== proof.model.sourceSha256) throw new Error('The fitting model must match the locked model bytes.');
  setup ??= {
    tool: proof.tool, renderer: proof.render, size: proof.size, cssSize: proof.cssSize,
    deviceScaleFactor: proof.deviceScaleFactor, fps: proof.fps, quality: proof.render.quality,
    cameras: 'Three-quarter, side, portrait and 28 degrees above the floor (home viewing angle)',
  };
  rows.push({
    id: shot.name, kind: 'still', file: proof.output.file, sidecar: `${shot.name}.json`,
    lookFor: `${shot.outfitPreview.piece === 'ear-bow' ? 'Ribbon by one ear, with the face and neck clear' : 'Triangular cloth over the upper back, with the neck clear'}; ${names[shot.outfitPreview.season]}; ${shot.mood === 'curious' ? 'ears raised' : 'relaxed ear position'}.`,
    piece: proof.outfitPreview.piece, season: proof.outfitPreview.season, colours: proof.outfitPreview.colours,
    camera: proof.camera, clips: proof.clips, seconds: proof.still.atSeconds,
    posture: proof.posture, mood: proof.mood, eyesClosed: proof.still.eyesClosed,
    modelSha256: modelHash, sha256: proof.output.sha256,
  });
}
rows.push({ id: 'knit', kind: 'flat sketch', file: 'knit-sketch.svg', lookFor: 'Open-neck knit silhouette and four fabric colours.', sha256: sha256(sketch) });
await writeFile(path.join(out, 'index.json'), JSON.stringify({
  schemaVersion: 1, gate: 'G27', round: 1, date: '2026-12-21',
  about: 'Wardrobe fitting study: one ear ribbon, an upper-back kerchief and a flat knit sketch. No game or model changes.',
  setup, rows, notRendered: [
    { piece: 'knit', reason: 'A fitted knit needs its own modelling and motion study after the style is chosen.' },
    { piece: 'all', reason: 'Motion and in-game fitting follow the key-pose choice. These are standing studio stills.' },
  ],
}, null, 2) + '\n');
