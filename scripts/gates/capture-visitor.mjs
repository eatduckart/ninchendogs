/** G26 bird-motion studies of the actual window, with no dog models or audio. */
/* global window */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const port = Number(process.argv[2] ?? 5369);
const root = resolve('scripts/assets/capture/page');
const out = resolve('artifacts/c5/held-back');
const fps = 24;
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
await mkdir(out, { recursive: true });
const server = await createServer({ configFile: false, root, publicDir: false, logLevel: 'warn',
  cacheDir: resolve(`node_modules/.vite-visitor-study-${port}`),
  server: { port, strictPort: true, host: '127.0.0.1', hmr: false,
    fs: { strict: true, allow: [root, resolve('src'), resolve('node_modules')] } },
  optimizeDeps: { entries: [resolve(root, 'visitor-study.html')] },
});
await server.listen();
let browser;
const rows = [];
try {
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  let size;
  for (const [part, hour, direction] of [['day', 13, 1], ['night', 23, -1]]) {
    const page = await browser.newPage({ viewport: { width: 640, height: 420 }, deviceScaleFactor: 2 });
    try {
      await page.goto(`http://127.0.0.1:${port}/visitor-study.html?hour=${hour}`);
      await page.waitForFunction(() => window.visitorStudy, null, { timeout: 120_000 });
      const seconds = await page.evaluate(() => window.visitorStudy.seconds);
      const frames = Math.ceil(seconds * fps) + 1;
      const folder = resolve(out, `${part}-frames`);
      await mkdir(folder, { recursive: true });
      for (let n = 0; n < frames; n++) {
        const encoded = await page.evaluate(({ direction, seconds }) => window.visitorStudy.frame(direction, seconds), { direction, seconds: n / fps });
        const bytes = Buffer.from(encoded, 'base64');
        size ??= [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
        await writeFile(resolve(folder, `frame${String(n).padStart(3, '0')}.png`), bytes);
      }
      const file = `${part}-visitor.mp4`;
      execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-framerate', String(fps), '-i', resolve(folder, 'frame%03d.png'),
        '-frames:v', String(frames), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', '-movflags', '+faststart', resolve(out, file)]);
      rows.push({ id: `${part}-visitor`, kind: 'video', file, sha256: sha(await readFile(resolve(out, file))), hour,
        lookFor: `The plain brown bird travels sideways, perches at the same height on the actual sill, and continues across in ${part} light.`,
        clips: [], seconds: frames / fps, posture: null, modelSha256: [], frameFolder: `${part}-frames`, size });
      console.log(`${part}: ${frames} frames at ${size.join(' × ')}`);
    } finally { await page.close(); }
  }
  await writeFile(resolve(out, 'index.json'), JSON.stringify({ schemaVersion: 1, gate: 'G26', round: 3,
    date: new Date().toISOString().slice(0, 10), about: 'A quiet garden bird visiting the existing exterior sill, in both directions.',
    setup: { tool: 'scripts/gates/capture-visitor.mjs', page: 'scripts/assets/capture/page/visitor-study.html', size, cssSize: [640, 420],
      fps, renderer: `Chrome ${browser.version()}`, quality: 'balanced', cameras: 'Window-sill study, no dog models in these clips' },
    rows, notRendered: [{ reason: 'The in-room creative and phone checks follow the G26 look and motion choices.' }] }, null, 2) + '\n');
} finally {
  await browser?.close();
  await server.close();
}
