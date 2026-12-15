// Paired app icon from the two flat marks at true relative size (Loki = 75% of Remy). No generation.
import sharp from 'sharp';
const [remyPath, lokiPath, out, bg = '#BBCCCC'] = process.argv.slice(2);
const S = 1024, H = 690, ratio = 0.75;
const remy = await sharp(remyPath).trim().resize({ height: H }).png().toBuffer({ resolveWithObject: true });
const loki = await sharp(lokiPath).trim().resize({ height: Math.round(H * ratio) }).png().toBuffer({ resolveWithObject: true });
const ground = S - 40; // both busts stand on the same line, a little above the edge
const remyLeft = Math.round(S * 0.37 - remy.info.width / 2);
const lokiLeft = Math.round(S * 0.73 - loki.info.width / 2);
await sharp({ create: { width: S, height: S, channels: 4, background: bg } })
  .composite([
    { input: remy.data, left: Math.max(0, remyLeft), top: ground - remy.info.height },
    { input: loki.data, left: Math.min(S - loki.info.width, lokiLeft), top: ground - loki.info.height },
  ])
  .flatten({ background: bg }).png().toFile(out);
console.log('ok', out, remy.info.width, loki.info.width);
