/** G25 food shapes immediately after serving, in the two ordinary home framings. */
/* global window, requestAnimationFrame -- browser-side measurement callbacks */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { FOOD_IDS } from '../../src/game/ids.ts';

const base = process.argv[2] ?? 'http://127.0.0.1:5365';
const out = resolve('artifacts/c2/held-back');
const size = { width: 390, height: 844 };
const scale = 2;
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const rows = [];
// Check the actual eye morphs as well as the blink clock. A still is selected only while
// both faces are clearly awake, with enough open-eye time to take the screenshot.
function clearSnapshot() {
  const snapshot = window.ninchendogsDev?.snapshot();
  return snapshot?.dogs.length === 2 && snapshot.dogs.every((dog) => {
    const drawn = dog.drawn;
    return drawn && drawn.blink === null && drawn.eyesOpen.seconds > 0.35
      && drawn.eyesOpen.seconds < drawn.eyesOpen.most - 0.3
      && drawn.gaze.face.z > 0.55 && dog.posture !== 'nap'
      && Object.entries(drawn.morphs).every(([name, value]) => /breath/i.test(name) || value < 0.05);
  }) ? snapshot : null;
}
async function clearFaces(page) {
  const handle = await page.waitForFunction(clearSnapshot, null, { timeout: 30_000 });
  return handle.jsonValue();
}

async function captureClear(page, file) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    const snapshot = await clearFaces(page);
    const bytes = await page.screenshot({ path: resolve(out, `candidate-${file.slice(0, -4)}-${attempt}.png`) });
    const after = await page.evaluate(clearSnapshot);
    if (after && after.dogs.every((dog, i) => dog.drawn.eyesOpen.seconds >= snapshot.dogs[i].drawn.eyesOpen.seconds)) {
      await writeFile(resolve(out, file), bytes);
      return { snapshot, bytes };
    }
  }
  throw new Error('The still needs a fresh open-eye moment.');
}

try {
  for (const food of FOOD_IDS) {
    for (const far of [false, true]) {
      const page = await browser.newPage({ viewport: size, deviceScaleFactor: scale, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
      try {
        await page.addInitScript(({ far }) => {
          localStorage.setItem('ninchendogs.gates.v1', JSON.stringify({ 'care.foodLook': 'pieces', 'care.pour': 'instant' }));
          localStorage.setItem('ninchendogs.settings.v1', JSON.stringify({ quality: 'balanced', reducedMotion: far ? 'on' : 'off', music: false, sound: false, dogSounds: false }));
          localStorage.setItem('ninchendogs.hints.v1', JSON.stringify(['pet', 'care', 'install-ios']));
        }, { far });
        await page.goto(`${base}/?dev=1&seed=42`);
        await page.waitForSelector('#app[data-phase="ready"]', { timeout: 120_000 });
        await clearFaces(page);
        await page.addStyleTag({ content: '#dev-tools { visibility: hidden !important; }' });
        await page.getByTestId('care-open').click();
        await page.getByTestId('care-food').click();
        await page.getByTestId(`food-${food}`).click();
        await page.getByTestId('care-open').waitFor();
        await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
        await page.waitForTimeout(300);
        const file = `${food}-${far ? 'far' : 'near'}.png`;
        const { snapshot, bytes } = await captureClear(page, file);
        const modelHashes = [];
        for (const dog of snapshot.dogs) {
          const model = JSON.parse(await readFile(resolve('src/dogs', dog.id, 'model.generated.json'), 'utf8'));
          const actual = sha(await readFile(resolve('public/dogs', dog.id, 'model.glb')));
          if (actual !== model.sha256) throw new Error('The model bytes differ from their receipt.');
          modelHashes.push(actual);
        }
        rows.push({
          id: `${food}-${far ? 'far' : 'near'}`, kind: 'still', file, sha256: sha(bytes), food,
          lookFor: `Freshly served ${food}, both dogs and the bowl in the ${far ? 'whole-floor' : 'Follow'} view.`,
          camera: far ? 'far' : 'near', clips: snapshot.dogs.map((dog) => dog.drawn.clips), seconds: snapshot.drawnSimTime,
          posture: snapshot.dogs.map((dog) => dog.posture), modelSha256: modelHashes,
        });
        console.log(`${food} ${far ? 'far' : 'near'}: ${rows.length} views recorded`);
      } finally { await page.close(); }
    }
  }
  await writeFile(resolve(out, 'index.json'), JSON.stringify({
    schemaVersion: 1, gate: 'G25', round: 1, date: new Date().toISOString().slice(0, 10),
    about: 'The four distinct food shapes in the ordinary room, just after serving.',
    setup: { tool: 'scripts/gates/capture-food-shapes.mjs', url: base, size: [size.width * scale, size.height * scale], cssSize: [size.width, size.height], fps: null, deviceScaleFactor: scale, renderer: `Chrome ${browser.version()}`, quality: 'balanced', seed: 42, cameras: 'Follow and reduced-motion whole floor' },
    rows, notRendered: [{ reason: 'The container and pouring motion are the second G25 slice, following review of these food shapes.' }],
  }, null, 2) + '\n');
} finally { await browser.close(); }
