// Cut a subject out of a plain, near-uniform studio background (for review-gate pictures).
// Flood-fills from the image border through low-chroma pixels close to the border colour,
// so interior pale fur is kept. Usage: node cutout.mjs <in.png> <out.webp> [width]
import sharp from 'sharp';

const [input, output, widthArg] = process.argv.slice(2);
const { data, info } = await sharp(input).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const { width: w, height: h } = info;
const px = (x, y) => (y * w + x) * 4;
const chroma = (i) => Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2]);
const luma = (i) => (data[i] + data[i + 1] + data[i + 2]) / 3;

let lo = 255, hi = 0;
for (let x = 0; x < w; x++) for (const y of [0, h - 1]) { const l = luma(px(x, y)); lo = Math.min(lo, l); hi = Math.max(hi, l); }
for (let y = 0; y < h; y++) for (const x of [0, w - 1]) { const l = luma(px(x, y)); lo = Math.min(lo, l); hi = Math.max(hi, l); }
const isBg = (i) => chroma(i) <= 16 && luma(i) >= lo - 18 && luma(i) <= hi + 18;

const bg = new Uint8Array(w * h);
const stack = [];
for (let x = 0; x < w; x++) { stack.push([x, 0], [x, h - 1]); }
for (let y = 0; y < h; y++) { stack.push([0, y], [w - 1, y]); }
while (stack.length) {
  const [x, y] = stack.pop();
  if (x < 0 || y < 0 || x >= w || y >= h) continue;
  const k = y * w + x;
  if (bg[k] || !isBg(k * 4)) continue;
  bg[k] = 1;
  stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
}
// Soft edge: foreground pixels touching background fade by how close they are to the ground.
for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
  const k = y * w + x, i = k * 4;
  if (bg[k]) { data[i + 3] = 0; continue; }
  const edge = (x > 0 && bg[k - 1]) || (x < w - 1 && bg[k + 1]) || (y > 0 && bg[k - w]) || (y < h - 1 && bg[k + w]);
  if (edge) data[i + 3] = Math.min(255, Math.max(90, chroma(i) * 9));
}
const width = Number(widthArg) || 640;
await sharp(data, { raw: { width: w, height: h, channels: 4 } }).trim().resize({ width }).webp({ quality: 88, alphaQuality: 90 }).toFile(output);
console.log('ok', output, `border luma ${lo.toFixed(0)}-${hi.toFixed(0)}`);
