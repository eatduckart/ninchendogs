/** G15 round two. Run from the repo root with node scripts/gates/capture-weave.mjs [port]. */
/* global window, document */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const port = Number(process.argv[2] ?? 5392);
assert.ok(Number.isInteger(port) && port >= 5320 && port < 5400);
const origin = `http://127.0.0.1:${port}`;
const root = resolve('scripts/assets/capture/page');
const output = resolve('artifacts/g15-round-2/held-back');
const fps = 30, frame = 63, frames = fps * 7;
const views = [
  { width: 390, height: 844 },
  { width: 884, height: 1104 },
];
await mkdir(output, { recursive: true });
const server = await createServer({
  root, configFile: false, publicDir: resolve('public'), logLevel: 'warn',
  cacheDir: resolve(`node_modules/.vite-weave-${port}`),
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { host: '127.0.0.1', port, strictPort: true, hmr: false, watch: null,
    fs: { strict: true, allow: [root, resolve('src'), resolve('node_modules'), resolve('public')] } },
});
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ channel: 'chrome' });
  const rows = [];
  for (const { width, height } of views) {
    const page = await browser.newPage({
      viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block',
    });
    const issues = [];
    page.on('pageerror', err => issues.push(err.name));
    page.on('response', r => { if (r.status() >= 400) issues.push(r.status()); });
    await page.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    await page.goto(origin + '/weave-study.html');
    await page.waitForFunction(() => typeof window.weaveStudy === 'function');
    for (const quality of ['balanced', 'low']) {
      const result = await page.evaluate(options => window.weaveStudy(document.querySelector('canvas'), options),
        { quality, frame, frames, fps });
      assert.deepEqual(issues, []);
      assert.equal(result.width, 580);
      assert.deepEqual(result.heights, [4, 5, 6, 4, 5, 6]);
      assert.equal(result.mapped, quality === 'balanced');
      assert.ok(result.active && result.screen > 0);
      assert.equal(result.margin.length, 2);
      assert.ok(result.margin.every(mm => mm > 0));
      const bytes = Buffer.from(result.image, 'base64');
      const file = `study-0${rows.length + 1}.png`;
      await writeFile(resolve(output, file), bytes);
      rows.push({
        file, kind: 'still', sha256: createHash('sha256').update(bytes).digest('hex'),
        lookFor: 'A clear woven border around each standing pose, with a shadow on each mat.',
        size: result.size, cssSize: [width, height], quality, posture: 'stand',
        modelSha256: result.hashes, clips: result.poses.flat(), seconds: frame / fps,
        edgeMarginMm: result.margin, screenMarginPx: result.screen,
      });
      console.log(file, quality, result.size.join(' × '), 'edge margins in mm', result.margin);
    }
    await page.close();
  }
  await writeFile(resolve(output, 'index.json'), JSON.stringify({
    schemaVersion: 1, gate: 'G15', round: 2, date: new Date().toISOString().slice(0, 10),
    about: 'Two 58 cm samples on bare boards. The larger size has no placement under the current clearances.',
    head: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    setup: { tool: 'scripts/gates/capture-weave.mjs', renderer: browser.version(), fps, frames,
      size: views.map(v => [v.width, v.height]), deviceScaleFactor: 2, quality: ['balanced', 'low'],
      outfit: 'Plain coats for this size study only.',
      cameras: 'Home follow camera. Both face forward, each standing on a sample.' },
    rows, notRendered: [{ reason: 'This is a size study only. The regular rug and room plan stay in play.' }],
  }, null, 2) + '\n');
} finally {
  await browser?.close();
  await server.close();
}
