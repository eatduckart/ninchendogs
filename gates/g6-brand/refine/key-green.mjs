// Recover transparency for the Krea masked edits (no generation, no cost).
// The masked Nano Banana 3 edit refuses an RGBA base, so the chosen mark was flattened on flat
// chroma green #00B140 and edited opaque. Here the green is keyed back out with a classic
// green-difference key: nothing in the mark leans green (white and cream fur, grey shading, navy
// outline, brown eyes, black nose), so a pixel's green lean G - max(R, B) measures how much key
// colour is mixed into it. Alpha = 1 - lean / lean(key), and edge pixels are unmixed so no green
// fringe is left on the outline or on the soft chest edge.
// Run from the repo root:
//   node gates/g6-brand/refine/key-green.mjs <raw-on-green.png> <out.png> [mask.png base-on-green.png]
// With the mask and the edit base it also reports how much changed outside the mask.
import sharp from 'sharp';

const KEY = [0x00, 0xb1, 0x40];
const KEY_LEAN = KEY[1] - Math.max(KEY[0], KEY[2]); // 113
const TOL = 8; // small drift in the generated green still keys fully
const [, , input, output, maskFile, baseFile] = process.argv;

const { data, info } = await sharp(input).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const { width: W, height: H } = info;
const out = Buffer.alloc(W * H * 4);
let clear = 0, partial = 0;
for (let i = 0; i < W * H; i++) {
  const p = [data[i * 3], data[i * 3 + 1], data[i * 3 + 2]];
  const greenLean = p[1] - Math.max(p[0], p[2]);
  const a = Math.min(1, Math.max(0, 1 - greenLean / (KEY_LEAN - TOL)));
  let rgb = p;
  if (a < 1 && a > 0) {
    rgb = p.map((v, c) => Math.min(255, Math.max(0, Math.round((v - (1 - a) * KEY[c]) / a))));
    partial++;
  }
  if (a === 0) { rgb = [0, 0, 0]; clear++; }
  out[i * 4] = rgb[0]; out[i * 4 + 1] = rgb[1]; out[i * 4 + 2] = rgb[2]; out[i * 4 + 3] = Math.round(a * 255);
}
await sharp(out, { raw: { width: W, height: H, channels: 4 } }).png().toFile(output);
const report = { input, output, width: W, height: H, transparentPx: clear, edgePx: partial };

if (maskFile && baseFile) {
  const m = await sharp(maskFile).greyscale().resize(W, H).raw().toBuffer();
  const b = await sharp(baseFile).removeAlpha().resize(W, H).raw().toBuffer();
  let n = 0, sum = 0, big = 0, nIn = 0, sumIn = 0;
  for (let i = 0; i < W * H; i++) {
    const dd = (Math.abs(data[i * 3] - b[i * 3]) + Math.abs(data[i * 3 + 1] - b[i * 3 + 1]) + Math.abs(data[i * 3 + 2] - b[i * 3 + 2])) / 3;
    if (m[i] < 128) { n++; sum += dd; if (dd > 24) big++; } else { nIn++; sumIn += dd; }
  }
  report.outsideMask = { meanAbsDiff: +(sum / n).toFixed(2), pctPixelsChangedOver24: +(100 * big / n).toFixed(2) };
  report.insideMask = { meanAbsDiff: +(sumIn / nIn).toFixed(2) };
}
console.log(JSON.stringify(report));
