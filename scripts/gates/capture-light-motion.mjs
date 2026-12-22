/** G26 motion evidence from the existing home view, with the visual clock stepped for review. */
/* global window */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { auditLampStudy, lampSequence, lampStudies } from './lamp-motion.mjs';

// Pass --lamps for round 7. The earlier light study keeps its own shots and directory.
const lamps = process.argv.includes('--lamps');
const port = Number(process.argv.slice(2).find((arg) => /^\d+$/.test(arg)) ?? 5372);
const out = resolve(lamps ? 'artifacts/g26-lamp-motion-fine/held-back' : 'artifacts/g26-motion/held-back');
const root = resolve('scripts/assets/capture/page');
const pagePath = 'scripts/assets/capture/page/light-motion.html';
const viewport = { width: 390, height: 844 };
const ratio = 2;
const fps = 24;
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const shots = lamps ? lampStudies : [
  { id: 'morning-midday', start: 8, boundary: 11, camera: 'near' },
  { id: 'midday-evening', start: 13, boundary: 17, camera: 'near' },
  { id: 'evening-night', start: 19, boundary: 21, camera: 'near' },
  { id: 'whole-floor-evening', start: 13, boundary: 17, camera: 'far' },
];
await mkdir(out, { recursive: true });
if ((await readdir(out)).length) throw new Error('Keep the earlier package intact. Choose a fresh folder.');
const server = await createServer({ configFile: false, root, publicDir: resolve('public'), logLevel: 'warn',
  cacheDir: resolve(`node_modules/.vite-light-motion-${port}`),
  server: { host: '127.0.0.1', port, strictPort: true, hmr: false,
    fs: { strict: true, allow: [root, resolve('src'), resolve('public'), resolve('node_modules')] } },
  optimizeDeps: { entries: [resolve(pagePath)] },
});
await server.listen();
let browser;
const rows = [];
try {
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  for (const shot of shots) {
    const page = await browser.newPage({ viewport, deviceScaleFactor: ratio });
    const reports = [];
    page.on('pageerror', (error) => reports.push(error.message));
    try {
      const options = lamps ? (shot.visitor ? '&lamps&visitor' : '&lamps') : '';
      await page.goto(`http://127.0.0.1:${port}/light-motion.html?hour=${shot.start}&camera=${shot.camera}${options}`);
      await page.waitForFunction(() => window.lightStudy, null, { timeout: 180_000 });
      const folder = resolve(out, `${shot.id}-frames`);
      await mkdir(folder, { recursive: true });
      const audit = [];
      const roster = await page.evaluate(() => window.lightStudy.subjects);
      const framing = await page.evaluate(() => window.lightStudy.framing());
      const read = (minute) => page.evaluate((minute) => window.lightStudy.frame(minute), minute);
      const save = async ({ minute, png, probe, room }) => {
        const n = audit.length;
        const bytes = Buffer.from(png, 'base64');
        await writeFile(resolve(folder, `frame${String(n).padStart(3, '0')}.png`), bytes);
        audit.push({ n, elapsed: n / fps, minute, probe, room, sha256: sha(bytes) });
      };
      if (lamps) {
        const wait = () => page.evaluate(() => window.lightStudy.waitSecond());
        for await (const frame of lampSequence(shot, fps, read, wait)) await save(frame);
      } else {
        for (let n = 0; n < 12 * fps; n++) {
          const share = Math.max(0, Math.min(1, (n / fps - 0.5) / 4));
          const minute = shot.boundary * 60 - 31 + share * 62;
          await save({ minute, ...await read(minute) });
        }
      }
      const frames = audit.length;
      const seconds = frames / fps;
      const clock = lamps ? await page.evaluate(() => window.lightStudy.timing()) : undefined;
      const checks = lamps ? auditLampStudy(shot, audit, fps, clock) : undefined;
      if (reports.length) throw new Error('The room capture has a page report.');
      const models = [];
      const subjects = roster.map(({ id }) => audit[0].probe.dogs.find((entry) => entry.dog === id));
      if (subjects.some((subject) => !subject) || audit.some(({ probe }) => probe.dogs.length !== roster.length)) {
        throw new Error('Both subjects must draw together.');
      }
      for (const { id } of roster) {
        const receipt = JSON.parse(await readFile(resolve('src/dogs', id, 'model.generated.json'), 'utf8'));
        const actual = sha(await readFile(resolve('public/dogs', id, 'model.glb')));
        if (actual !== receipt.sha256) throw new Error('The model bytes differ from their receipt.');
        models.push(actual);
      }
      const vitals = roster.map(({ id, breath }) => {
        const samples = audit.map(({ probe }) => probe.dogs.find((entry) => entry.dog === id));
        if (samples.some((sample) => !sample)) throw new Error('Both subjects must draw together.');
        const blinkFrames = samples.filter((sample) => sample.blink !== null).length;
        const breathValues = breath ? samples.map((sample) => sample.morphs[breath]) : [];
        const breathRange = breath ? [Math.min(...breathValues), Math.max(...breathValues)] : null;
        if (!blinkFrames || (breathRange && (!breathRange.every(Number.isFinite) || breathRange[0] === breathRange[1]))) {
          throw new Error('The signs of life need another capture check.');
        }
        return {
          minFaceForward: Math.min(...samples.map((sample) => sample.gaze.face.z)),
          maxMoodLid: Math.max(...samples.map((sample) => sample.mood.lidClose)),
          blinkFrames,
          breathRange,
          actions: [...new Set(samples.map((sample) => sample.shown.action))],
          rootHeights: [...new Set(samples.map((sample) => sample.root.y))],
        };
      });
      const file = `${shot.id}.mp4`;
      execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-framerate', String(fps), '-i', resolve(folder, 'frame%03d.png'),
        '-frames:v', String(frames), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', '-movflags', '+faststart', resolve(out, file)]);
      await writeFile(resolve(out, `${shot.id}-audit.json`), JSON.stringify({ framing, vitals, audit }, null, 2) + '\n');
      rows.push({ id: shot.id, kind: 'video', file, sha256: sha(await readFile(resolve(out, file))),
        lookFor: shot.lookFor ?? `The pocket park and room light blend around the ${shot.boundary}:00 boundary, with both dogs in their existing idle, ${shot.camera} framing.`,
        checks, clock,
        clips: subjects.map((subject) => subject.clips), posture: 'stand', camera: shot.camera, seconds, modelSha256: models, frameFolder: `${shot.id}-frames`,
        audit: `${shot.id}-audit.json`, size: [viewport.width * ratio, viewport.height * ratio], vitals });
      console.log(`${shot.id}: ${frames} frames, vitals ${JSON.stringify(vitals)}`);
    } finally { await page.close(); }
  }
  await writeFile(resolve(out, 'index.json'), JSON.stringify({ schemaVersion: 1, gate: 'G26', round: lamps ? 7 : 5,
    date: new Date().toISOString().slice(0, 10), about: lamps ? 'The four lamps and a separate visit on the evening sill.'
      : 'Gradual changes through the four light profiles with the approved pocket park.',
    setup: { tool: 'scripts/gates/capture-light-motion.mjs', args: lamps ? ['--lamps'] : undefined, page: pagePath, size: [viewport.width * ratio, viewport.height * ratio],
      cssSize: [viewport.width, viewport.height], fps, deviceScaleFactor: ratio, renderer: `Chrome ${browser.version()}`, quality: 'balanced', seed: 42,
      cameras: lamps ? 'Follow and reduced-motion whole floor, ordinary starting idle scene' : 'Follow and whole-floor view, ordinary starting idle scene',
      timing: lamps ? '120 view steps per second throughout. Save every fifth step. Steady at 19 or 23. For dusk, later and dawn, only the visual clock crosses 62 minutes in eight seconds.' : undefined,
      sourceCommit: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim() },
    rows, notRendered: [{ reason: lamps ? 'The visitor appears only on its own card. The phone checks follow the motion choices.'
      : 'Side lamps and garden visitor are kept off for this separately approved light and garden round. Phone acceptance follows.' }] }, null, 2) + '\n');
} finally { await browser?.close(); await server.close(); }
