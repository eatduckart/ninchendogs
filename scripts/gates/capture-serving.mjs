/** Frame-exact G25 container clips, without any model or dog render. */
/* global window */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { FOOD_IDS } from '../../src/game/ids.ts';

const port = Number(process.argv[2] ?? 5366);
const root = resolve('scripts/assets/capture/page');
const out = resolve('artifacts/c2b/held-back');
const fps = 24;
const frames = 30;
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
await mkdir(out, { recursive: true });
const server = await createServer({ configFile: false, root, publicDir: false, logLevel: 'warn',
  cacheDir: resolve(`node_modules/.vite-serving-study-${port}`),
  server: { port, strictPort: true, host: '127.0.0.1', hmr: false,
    fs: { strict: true, allow: [root, resolve('src'), resolve('node_modules')] } },
  optimizeDeps: { entries: [resolve(root, 'serving-study.html')] },
});
await server.listen();
let browser;
const rows = [];
try {
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await browser.newPage({ viewport: { width: 640, height: 640 }, deviceScaleFactor: 2 });
  await page.goto(`http://127.0.0.1:${port}/serving-study.html`);
  await page.waitForFunction(() => window.servingStudy);
  const renderer = await browser.version();
  let size;
  for (const food of FOOD_IDS) {
    const folder = resolve(out, `${food}-frames`);
    await mkdir(folder, { recursive: true });
    await page.evaluate(() => window.servingStudy.start());
    for (let n = 0; n < frames; n++) {
      const encoded = await page.evaluate(({ food, seconds }) => window.servingStudy.frame(food, seconds), { food, seconds: n / fps });
      const bytes = Buffer.from(encoded, 'base64');
      size ??= [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
      await writeFile(resolve(folder, `frame${String(n).padStart(3, '0')}.png`), bytes);
    }
    const file = `${food}-pour.mp4`;
    execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-framerate', String(fps), '-i', resolve(folder, 'frame%03d.png'),
      '-frames:v', String(frames), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', '-movflags', '+faststart', resolve(out, file)]);
    rows.push({ id: `${food}-pour`, kind: 'video', file, sha256: sha(await readFile(resolve(out, file))), food,
      lookFor: `The ${food} container tips gently above the bowl, portions travel down into it, and the vessel returns upright.`,
      clips: [], seconds: frames / fps, posture: null, modelSha256: [], frameFolder: `${food}-frames`, size });
    console.log(`${food}: ${frames} frames, ${size.join(' × ')}`);
  }
  await writeFile(resolve(out, 'index.json'), JSON.stringify({ schemaVersion: 1, gate: 'G25', round: 2,
    date: new Date().toISOString().slice(0, 10), about: 'The four code-built serving containers and their room-only motion.',
    setup: { tool: 'scripts/gates/capture-serving.mjs', page: 'scripts/assets/capture/page/serving-study.html', size, cssSize: [640, 640],
      fps, renderer, quality: 'balanced', cameras: 'Close bowl study, three-quarter above; no dog models in this study' },
    rows, notRendered: [{ reason: 'The in-room phone and creative run follows the shape and container choices.' }] }, null, 2) + '\n');
} finally {
  await browser?.close();
  await server.close();
}
