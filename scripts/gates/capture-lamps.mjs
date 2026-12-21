/** G26 wall-lamp comparisons in the balanced home at the ordinary phone framing. */
/* global window */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { chromium } from 'playwright';

const base = process.argv[2] ?? 'http://127.0.0.1:5370';
const out = resolve('artifacts/c4b/held-back');
const size = { width: 390, height: 844 };
const scale = 2;
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
await mkdir(out, { recursive: true });

function awake() {
  const snapshot = window.ninchendogsDev?.snapshot();
  return snapshot?.simTime >= 7 && snapshot.dogs.length === 2 && snapshot.dogs.every((dog) => {
    const drawn = dog.drawn;
    return drawn && drawn.blink === null && drawn.eyesOpen.seconds > 0.35
      && drawn.eyesOpen.seconds < drawn.eyesOpen.most - 0.3 && drawn.gaze.face.z > 0.55 && dog.posture !== 'nap'
      && Object.entries(drawn.morphs).every(([name, value]) => /breath/i.test(name) || value < 0.05);
  }) ? snapshot : null;
}

async function captureAwake(page, file) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    const snapshot = await (await page.waitForFunction(awake, null, { timeout: 45_000 })).jsonValue();
    const bytes = await page.screenshot({ path: resolve(out, `candidate-${file.slice(0, -4)}-${attempt}.png`) });
    const after = await page.evaluate(awake);
    if (after && after.dogs.every((dog, i) => dog.drawn.eyesOpen.seconds >= snapshot.dogs[i].drawn.eyesOpen.seconds)) {
      await writeFile(resolve(out, file), bytes);
      return { snapshot, bytes };
    }
  }
  throw new Error('The still needs a fresh open-eye moment.');
}

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const rows = [];
try {
  for (const option of ['patch', 'wall-lamps']) {
    for (const [part, hour] of [['evening', 19], ['night', 23]]) for (const far of [false, true]) {
      const page = await browser.newPage({ viewport: size, deviceScaleFactor: scale, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
      try {
        await page.addInitScript(({ option, far }) => {
          const gates = { 'home.daylight': option === 'wall-lamps' ? 'local-clock-lamps' : 'local-clock' };
          localStorage.setItem('ninchendogs.gates.v1', JSON.stringify(gates));
          localStorage.setItem('ninchendogs.settings.v1', JSON.stringify({ quality: 'balanced', music: false, sound: false, dogSounds: false, reducedMotion: far ? 'on' : 'off' }));
          localStorage.setItem('ninchendogs.hints.v1', JSON.stringify(['pet', 'care', 'install-ios']));
        }, { option, far });
        await page.goto(`${base}/?dev=1&seed=42&lightHour=${hour}`);
        await page.waitForSelector('#app[data-phase="ready"]', { timeout: 120_000 });
        await page.addStyleTag({ content: '#dev-tools { visibility: hidden !important; }' });
        const camera = far ? 'far' : 'near';
        const file = `${option}-${part}-${camera}.png`;
        const { snapshot, bytes } = await captureAwake(page, file);
        const models = [];
        for (const dog of snapshot.dogs) {
          const receipt = JSON.parse(await readFile(resolve('src/dogs', dog.id, 'model.generated.json'), 'utf8'));
          const actual = sha(await readFile(resolve('public/dogs', dog.id, 'model.glb')));
          if (actual !== receipt.sha256) throw new Error('The model bytes differ from their receipt.');
          models.push(actual);
        }
        rows.push({ id: file.slice(0, -4), kind: 'still', file, sha256: sha(bytes), option, hour, camera,
          lookFor: `${option}, ${part}, ${camera} framing with both dogs and floor shadows.`, clips: snapshot.dogs.map((dog) => dog.drawn.clips),
          seconds: snapshot.drawnSimTime, posture: snapshot.dogs.map((dog) => dog.posture), mood: snapshot.dogs.map((dog) => dog.mood), modelSha256: models });
        console.log(`${file}: ${rows.length} images recorded`);
      } finally { await page.close(); }
    }
  }
  await writeFile(resolve(out, 'index.json'), JSON.stringify({ schemaVersion: 1, gate: 'G26', round: 4, date: new Date().toISOString().slice(0, 10),
    about: 'The C4a evening and night room with or without the two soft wall lamps.',
    setup: { tool: 'scripts/gates/capture-lamps.mjs', url: base, size: [size.width * scale, size.height * scale], cssSize: [size.width, size.height],
      fps: null, deviceScaleFactor: scale, renderer: `Chrome ${browser.version()}`, quality: 'balanced', seed: 42, cameras: 'Follow and reduced-motion whole floor',
      controls: 'Current room controls, without a gate override' },
    rows, notRendered: [{ reason: 'The in-room and phone checks follow acceptance of the separate lamp stills.' }] }, null, 2) + '\n');
} finally { await browser.close(); }
