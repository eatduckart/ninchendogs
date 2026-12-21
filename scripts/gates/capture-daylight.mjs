/** G26 lighting evidence from the running game, on a disposable balanced phone visit. */
/* global document, window, getComputedStyle -- browser-side measurement callbacks */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import sharp from 'sharp';

const base = process.argv[2] ?? 'http://127.0.0.1:5364';
const out = resolve('artifacts/c4a/held-back');
const size = { width: 390, height: 844 };
const scale = 2;
const parts = [['morning', 8], ['midday', 13], ['evening', 19], ['night', 23]];
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
await mkdir(out, { recursive: true });

async function visit(browser, { hour, far, mode = 'local-clock', keepDaytime = false }) {
  const page = await browser.newPage({ viewport: size, deviceScaleFactor: scale, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  await page.addInitScript(({ mode, far, keepDaytime }) => {
    localStorage.setItem('ninchendogs.gates.v1', JSON.stringify({ 'home.daylight': mode, 'hud.sceneControls': 'outline' }));
    localStorage.setItem('ninchendogs.settings.v1', JSON.stringify({ quality: 'balanced', music: false, sound: false, dogSounds: false, reducedMotion: far ? 'on' : 'off', keepDaytime }));
    localStorage.setItem('ninchendogs.hints.v1', JSON.stringify(['pet', 'care', 'install-ios']));
  }, { mode, far, keepDaytime });
  await page.goto(`${base}/?dev=1&seed=42&lightHour=${hour}`);
  await page.waitForFunction(() => ['ready', 'retry'].includes(document.querySelector('#app')?.getAttribute('data-phase') ?? ''), null, { timeout: 120_000 });
  if (await page.locator('#app').getAttribute('data-phase') !== 'ready') throw new Error('The room is getting things ready.');
  await page.waitForFunction(() => window.ninchendogsDev?.snapshot().dogs.every((dog) => !!dog.drawn));
  await page.addStyleTag({ content: '#dev-tools { visibility: hidden !important; }' });
  return page;
}

async function posed(page) {
  const handle = await page.waitForFunction(() => {
    const snapshot = window.ninchendogsDev?.snapshot();
    if (!snapshot || snapshot.simTime < 7 || snapshot.dogs.length !== 2) return null;
    return snapshot.dogs.every((dog) => dog.drawn && dog.drawn.blink === null && dog.drawn.eyesOpen.seconds > 0.3
      && dog.drawn.gaze.face.z > 0.55 && dog.drawn.mood.lidClose < 0.2 && dog.posture !== 'nap') ? snapshot : null;
  }, null, { timeout: 40_000 });
  return handle.jsonValue();
}

function lum(rgb) {
  const [r, g, b] = rgb.map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) {
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

async function nightContrast(page) {
  const detail = await page.evaluate(() => {
    const nodes = ['.nd-wordmark', '[data-testid="open-settings"]', '[data-testid="care-open"]'].map((selector) => document.querySelector(selector));
    const parse = (colour) => colour.match(/\d+(?:\.\d+)?/g).slice(0, 3).map(Number);
    const boxes = nodes.map((node) => {
      const box = node.getBoundingClientRect();
      const strokes = Array.from(node.querySelectorAll('svg'), (icon) => ({ width: parseFloat(getComputedStyle(icon).strokeWidth), colour: getComputedStyle(icon).stroke }));
      return { x: box.x, y: box.y, width: box.width, height: box.height, strokes, textShadow: getComputedStyle(node).textShadow };
    });
    return { paper: parse(boxes[1].strokes[0].colour), ink: parse(boxes[1].strokes[1].colour), boxes };
  });
  const pair = contrast(lum(detail.ink), lum(detail.paper));
  if (!Number.isFinite(pair) || pair < 4.5 || detail.boxes[0].textShadow === 'none' || detail.boxes.slice(1).some((box) => box.strokes.length !== 2 || box.strokes[0].width <= box.strokes[1].width)) {
    throw new Error('The room controls need their two-tone edge.');
  }
  const hide = await page.addStyleTag({ content: '.nd-hud { visibility: hidden !important; }' });
  const scene = await page.screenshot({ path: resolve(out, 'night-contrast-sample.png') });
  await hide.evaluate((el) => el.remove());
  const { data, info } = await sharp(scene).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const minimum = detail.boxes.map((box) => {
    let min = Infinity;
    for (let y = Math.floor(box.y * scale); y < Math.ceil((box.y + box.height) * scale); y++) {
      for (let x = Math.floor(box.x * scale); x < Math.ceil((box.x + box.width) * scale); x++) {
        if (x < 0 || y < 0 || x >= info.width || y >= info.height) continue;
        const i = (y * info.width + x) * info.channels;
        const background = lum([data[i], data[i + 1], data[i + 2]]);
        min = Math.min(min, Math.max(contrast(lum(detail.ink), background), contrast(lum(detail.paper), background)));
      }
    }
    return min;
  });
  if (minimum.some((ratio) => !Number.isFinite(ratio) || ratio < 3)) throw new Error('The night scene needs a clearer control edge.');
  return { pair, minimum, targets: detail.boxes.slice(1).map(({ width, height }) => [width, height]) };
}

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const rows = [];
let contrastResult;
try {
  for (const [part, hour] of parts) {
    for (const far of [false, true]) {
      const page = await visit(browser, { hour, far });
      try {
        const snapshot = await posed(page);
        const frame = far ? 'far' : 'near';
        const file = `${part}-${frame}.png`;
        const bytes = await page.screenshot({ path: resolve(out, file) });
        const models = [];
        for (const dog of snapshot.dogs) {
          const model = JSON.parse(await readFile(resolve('src/dogs', dog.id, 'model.generated.json'), 'utf8'));
          const actual = sha(await readFile(resolve('public/dogs', dog.id, 'model.glb')));
          if (actual !== model.sha256) throw new Error('The model bytes differ from their receipt.');
          models.push(actual);
        }
        const row = {
          id: `${part}-${frame}`, kind: 'still', file, sha256: sha(bytes),
          lookFor: `${part} light, both dogs and their floor shadows; ${frame} home view.`,
          hour, camera: frame, size: [size.width, size.height], modelSha256: models,
          clips: snapshot.dogs.map((dog) => dog.drawn.clips), seconds: snapshot.drawnSimTime,
          posture: snapshot.dogs.map((dog) => dog.posture), mood: snapshot.dogs.map((dog) => dog.mood),
        };
        rows.push(row);
        if (part === 'night' && !far) contrastResult = await nightContrast(page);
        console.log(`${part} ${frame}: ${rows.length} images recorded`);
      } finally { await page.close(); }
    }
  }
  // At the far camera the wall and window occupy a fixed crop, away from dogs, shadows and HUD.
  // Check that the original daytime picture is pixel-identical across the gate and the preference.
  const comparable = [];
  for (const [label, hour, mode, keepDaytime] of [['off-morning', 8, 'daytime', false], ['off-night', 23, 'daytime', false], ['keep-daytime', 23, 'local-clock', true], ['clock-midday', 13, 'local-clock', false]]) {
    const page = await visit(browser, { hour, far: true, mode, keepDaytime });
    try {
      await posed(page);
      const bytes = await page.screenshot({ path: resolve(out, `${label}-comparison.png`) });
      const crop = await sharp(bytes).extract({ left: 50, top: 200, width: 680, height: 650 }).raw().toBuffer();
      comparable.push({ label, sha256: sha(crop) });
    } finally { await page.close(); }
  }
  if (new Set(comparable.map((entry) => entry.sha256)).size !== 1) throw new Error('The fixed daytime picture needs a comparison.');
  // The Settings control updates the current scene without a reload and stores its choice.
  const togglePage = await visit(browser, { hour: 23, far: true });
  try {
    await posed(togglePage);
    await togglePage.getByTestId('open-settings').click();
    const toggle = togglePage.getByRole('switch', { name: 'Keep daytime' });
    await toggle.click();
    if (!await toggle.isChecked()) throw new Error('The daytime setting needs another check.');
    await togglePage.keyboard.press('Escape');
    const saved = await togglePage.evaluate(() => JSON.parse(localStorage.getItem('ninchendogs.settings.v1')).keepDaytime);
    if (saved !== true) throw new Error('The daytime preference is not in the device settings.');
    await togglePage.waitForTimeout(27_000);
    const bytes = await togglePage.screenshot({ path: resolve(out, 'daytime-setting-comparison.png') });
    const crop = await sharp(bytes).extract({ left: 50, top: 200, width: 680, height: 650 }).raw().toBuffer();
    comparable.push({ label: 'daytime after using Settings', sha256: sha(crop) });
    if (comparable.at(-1).sha256 !== comparable[0].sha256) throw new Error('The room is still settling into its daytime look.');
  } finally { await togglePage.close(); }
  await writeFile(resolve(out, 'checks.json'), JSON.stringify({ contrast: contrastResult, daytimeCrop: comparable }, null, 2) + '\n');
  await writeFile(resolve(out, 'index.json'), JSON.stringify({
    schemaVersion: 1, gate: 'G26', round: 1, date: new Date().toISOString().slice(0, 10),
    about: 'The local clock in the painted room; four times of day with near and whole-floor views.',
    setup: { tool: 'scripts/gates/capture-daylight.mjs', url: base, size: [size.width * scale, size.height * scale], cssSize: [size.width, size.height], fps: null, deviceScaleFactor: scale, renderer: `Chrome ${browser.version()}`, quality: 'balanced', seed: 42, cameras: 'Follow and reduced-motion whole floor' },
    rows, notRendered: [{ reason: 'The selected lighting direction is reviewed in stills. Moving scene light and in-game phone acceptance follow the stills.' }],
  }, null, 2) + '\n');
} finally { await browser.close(); }
