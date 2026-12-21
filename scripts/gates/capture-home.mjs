/**
 * Captures the home for gate G2 (how the home is framed) and the G3 controls, from the production
 * build in installed Chrome with a throwaway profile.
 *
 * For the framing the `home.camera` gate switch has decided (follow, since 2026-12-17; each option
 * while the gate is open) and every screen size: one shot once the dogs have come over, said hello
 * and settled, one mid-care (food served, the dogs at the bowls), and one at nap time (each dog
 * made ready for a rest from dev mode's State tab, then settled in its own nap spot: the sofa's
 * seat, the sunbeam). Each shot records whether any dog's body ran off the screen. While the gate
 * is open, dev mode's per-device gate override picks each framing, as it would on the owner's
 * phone; once it is decided the game has one framing and no override is set. The first-run hints
 * are marked as seen and the Dev button is hidden, so only the home shows. Each shot records how tall
 * each dog stands on screen in CSS px, read from the dev Gates tab's framing line (the pack's
 * standing height at the dog's spot, projected by the live camera).
 * At 390x844 it also takes, for G3, the home a moment after a real tap on each dog (a tap opens
 * nothing; the dog notices), the Wardrobe section in Settings (confirmed at G3), and the
 * open Care drawer and its food choice, a few seconds after each opens so a dog that comes over
 * hopefully is in the shot.
 *
 * Usage, with the build served on a free port in 5320 to 5399:
 *   npm run build
 *   npx vite preview --host 127.0.0.1 --port 5360 --strictPort
 *   node scripts/gates/capture-home.mjs --base http://127.0.0.1:5360 --out artifacts/b2/held-back/home
 *   node scripts/gates/capture-home.mjs --close-up
 *   node scripts/gates/capture-home.mjs --wardrobe
 *
 * With --close-up take only the G20 controls after a tap on each dog, returning through
 * Back each time. With --wardrobe take the bar and choices for packs with outfits at
 * phone size and on a narrow screen with enlarged text. Otherwise use the room choice.
 * Every still uses the balanced tier and an advancing sim clock.
 *
 * Writes <out>/g2/<option>-<size>-<moment>.png, <out>/g2/INDEX.json, <out>/g3/*.png and
 * <out>/g3/INDEX.json. A new run overwrites the decided framing's shots and rewrites g2/INDEX.json;
 * the shots of framings the game no longer has (wide and close, from the comparison before G2 was
 * decided) stay on disk and stay listed, under `earlier` in the index. Nothing here names a dog:
 * dogs are found through the page's shared selectors and the framing line, by their ids.
 */
/* global document, window -- the page functions below run in the browser */
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';
import { GATE_SWITCHES } from '../../src/config/gates.ts';

const { values: args } = parseArgs({
  options: {
    base: { type: 'string', default: 'http://127.0.0.1:5360' },
    out: { type: 'string' },
    'close-up': { type: 'boolean' },
    wardrobe: { type: 'boolean' },
    food: { type: 'string', default: 'salmon' },
    scale: { type: 'string', default: '2' },
  },
});

const BASE = args.base.replace(/\/$/, '');
const OUT = resolve(args.out ?? (args.wardrobe ? 'artifacts/b3/held-back/home' : 'artifacts/b2/held-back/home'));
const [item, folder] = relative(resolve(import.meta.dirname, '../../artifacts'), OUT).split(sep);
if (!/^[a-z0-9-]+$/.test(item) || folder !== 'held-back') throw new Error('Choose artifacts/<item>/held-back/ for captures.');
const CLOSE = args['close-up'] === true || args.wardrobe === true;
/** A special food, so even a particular eater comes over for it. */
const FOOD = args.food;
const SCALE = Number(args.scale);
const SIZES = [
  { width: 390, height: 844, label: 'a phone' },
  { width: 884, height: 1104, label: 'a large foldable, unfolded' },
];
const CAMERA = GATE_SWITCHES.find((sw) => sw.key === 'home.camera');
if (!CAMERA) throw new Error('The home.camera gate switch is not in src/config/gates.ts.');
/** The framings to capture: the decided one alone once G2 is decided, else every option. */
const OPTIONS = CAMERA.decided ? [CAMERA.decided] : CAMERA.options.map((option) => option.id);
const G3_OPTION = CAMERA.decided ?? CAMERA.provisional;
/** What each framing does, for the index (only the ones still offered are written). */
const NOTES = {
  follow: 'Moves gently to keep every dog in view, wherever it goes. Holds still while the dogs move about inside the frame; under reduced motion it holds one framing that fits the whole floor.',
};

/** Local storage keys the game reads (src/config/gates.ts, src/ui/storage.ts). */
const GATES_KEY = 'ninchendogs.gates.v1';
const HINTS_KEY = 'ninchendogs.hints.v1';
const SEEN_HINTS = ['pet', 'care', 'install-ios'];

const LOAD_TIMEOUT = 180_000;
/** The framing line is measured once a second. */
const READ_MS = 1100;
/** Settled: no dog's box moves more than this between three readings in a row. */
const STILL_PX = 4;
const SETTLE_MIN_MS = 8000;
const SETTLE_MAX_MS = 60_000;
const EATING_MAX_MS = 40_000;
const NAP_MAX_MS = 120_000;

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const sizeName = ({ width, height }) => `${width}x${height}`;

/** The framing line's data: [{ dog, heightPx, box }], or [] while it has not drawn yet. */
async function readFraming(page) {
  const raw = await page.getByTestId('dev-dog-framing').getAttribute('data-framing', { timeout: 5000 }).catch(() => null);
  return raw ? JSON.parse(raw) : [];
}

const centre = (box) => ({ x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 });

/** Waits for the greeting to pass and every dog to keep still for three readings. */
async function waitUntilSettled(page) {
  const started = Date.now();
  await sleep(SETTLE_MIN_MS);
  let still = 0;
  let last = await readFraming(page);
  while (Date.now() - started < SETTLE_MAX_MS) {
    await sleep(READ_MS);
    const now = await readFraming(page);
    const moved = now.length !== last.length || now.some((row, i) => {
      const a = centre(row.box);
      const b = centre(last[i].box);
      return row.dog !== last[i].dog || Math.hypot(a.x - b.x, a.y - b.y) > STILL_PX;
    });
    still = moved ? 0 : still + 1;
    last = now;
    if (now.length > 0 && still >= 3) return { settled: true, waitedMs: Date.now() - started };
  }
  return { settled: false, waitedMs: Date.now() - started };
}

/** Opens a fresh page in dev mode (the camera option chosen while G2 is open) and waits for the home. */
async function openHome(context, option) {
  const page = await context.newPage();
  await page.addInitScript(({ gatesKey, hintsKey, camera, hints, close }) => {
    const overrides = { 'home.closeUp': close ? 'close-up' : 'room' };
    if (camera) overrides['home.camera'] = camera;
    localStorage.setItem(gatesKey, JSON.stringify(overrides));
    localStorage.setItem('ninchendogs.settings.v1', JSON.stringify({ quality: 'balanced', music: false, sound: false, dogSounds: false }));
    localStorage.setItem(hintsKey, JSON.stringify(hints));
  }, { gatesKey: GATES_KEY, hintsKey: HINTS_KEY, camera: CAMERA.decided ? null : option, hints: SEEN_HINTS, close: CLOSE });
  await page.goto(`${BASE}/?dev=1${CLOSE ? '&seed=7' : ''}`);
  const app = page.locator('#app');
  await app.waitFor({ state: 'attached' });
  await page.waitForFunction(() => ['ready', 'retry'].includes(document.querySelector('#app')?.getAttribute('data-phase') ?? ''), null, { timeout: LOAD_TIMEOUT });
  if ((await app.getAttribute('data-phase')) !== 'ready') throw new Error('The home showed the calm retry instead of loading.');
  // The Gates tab carries the framing line; the panel is then hidden from every shot.
  await page.getByTestId('dev-toggle').tap();
  await page.getByTestId('dev-tab-gates').tap();
  await page.getByTestId('dev-dog-framing').waitFor({ timeout: 15_000 });
  await page.addStyleTag({ content: '#dev-tools { visibility: hidden !important; }' });
  return page;
}

async function shoot(page, file) {
  // Check either side of the still. Only write it when the drawn clock advanced.
  const clock = () => page.evaluate(() => window.ninchendogsDev.snapshot().drawnSimTime);
  const before = await clock();
  const bytes = await page.screenshot();
  const after = await clock();
  if (before === null || !(after > before)) throw new Error('Wait for a running view before taking a still.');
  await mkdir(join(file, '..'), { recursive: true });
  await writeFile(file, bytes);
  return readFraming(page);
}

/** Whether any dog's posed body runs past an edge of the screen. */
function offScreen(dogs, size) {
  return dogs.some(({ box }) => box.left < 0 || box.top < 0 || box.right > size.width || box.bottom > size.height);
}

/** Makes every dog at home ready for a rest (a dev-mode cheat, kept in a sandbox save), then waits for the naps. */
async function napTime(page) {
  const click = (locator) => locator.evaluate((el) => el.click());
  await click(page.getByTestId('dev-tab-state'));
  // Every want to its gentle cap for each dog, then every want but rest back to nothing, so a nap
  // is what each dog would like next. (A want's own button reads Clear once it is above zero.)
  const allReady = page.locator('#dev-tools button', { hasText: 'All ready' });
  await allReady.first().waitFor({ state: 'attached', timeout: 10_000 });
  for (const button of await allReady.all()) await click(button);
  await sleep(300);
  // All at once, in the page: each label flips as its want changes, so they are read only once.
  await page.evaluate(() => {
    for (const button of document.querySelectorAll('#dev-tools button[aria-label^="Clear: "]')) {
      if (!button.getAttribute('aria-label').startsWith('Clear: rest for ')) button.click();
    }
  });
  // The State tab lists each dog's posture: wait until every dog at home has settled into its nap.
  const started = Date.now();
  let napping = false;
  while (!napping && Date.now() - started < NAP_MAX_MS) {
    await sleep(1000);
    napping = await page.evaluate(() => {
      const postures = [...document.querySelectorAll('#dev-tools .dev-row')]
        .filter((row) => row.querySelector('dt')?.textContent === 'Posture')
        .map((row) => row.querySelector('dd')?.textContent);
      return postures.length > 0 && postures.every((posture) => posture === 'nap');
    });
  }
  await click(page.getByTestId('dev-tab-gates'));
  await page.getByTestId('dev-dog-framing').waitFor({ state: 'attached', timeout: 15_000 });
  // Long enough for the follow camera to finish easing.
  await sleep(4000);
  return { settled: napping, waitedMs: Date.now() - started };
}

/** Serves the food from the Care drawer, then waits for a dog to start eating. */
async function serveAndWait(page) {
  await page.getByTestId('care-open').tap();
  await page.getByTestId('care-food').tap();
  await page.getByTestId(`food-${FOOD}`).tap();
  const started = Date.now();
  while (Date.now() - started < EATING_MAX_MS) {
    const caption = (await page.locator('.nd-caption').textContent()) ?? '';
    if (/tucks into/.test(caption)) {
      // A moment more, so a second dog can reach the bowls too.
      await sleep(4000);
      return { eating: true, waitedMs: Date.now() - started };
    }
    await sleep(250);
  }
  return { eating: false, waitedMs: Date.now() - started };
}

async function captureG3(context) {
  const shots = [];
  const page = await openHome(context, G3_OPTION);
  const settle = await waitUntilSettled(page);
  const dogs = await readFraming(page);
  const size = '390x844';
  for (const [index, { dog }] of dogs.entries()) {
    // A real tap on the dog where it stands: the gesture layer sends it to the dogs, and nothing
    // opens over the scene. The shot is a moment later, as the dog notices.
    const now = (await readFraming(page)).find((row) => row.dog === dog);
    if (!now) continue;
    const { x, y } = centre(now.box);
    await page.touchscreen.tap(x, y);
    await sleep(900);
    const panels = await page.locator('#app [role="dialog"], #app dialog[open]').count();
    const name = `tap-${index + 1}-${size}.png`;
    shots.push({ file: `g3/${name}`, moment: 'a moment after a tap on the dog (nothing opens)', dog, panelsOpen: panels, framing: await shoot(page, join(OUT, 'g3', name)), settle });
  }

  // Bring the Wardrobe section in Settings into view.
  await page.getByTestId('open-settings').tap();
  await page.locator('dialog.nd-sheet').waitFor({ timeout: 5000 });
  const wardrobe = page.getByTestId('settings-wardrobe');
  if (await wardrobe.waitFor({ timeout: 3000 }).then(() => true, () => false)) {
    await wardrobe.scrollIntoViewIfNeeded();
    await sleep(500);
    const name = `settings-wardrobe-${size}.png`;
    shots.push({ file: `g3/${name}`, moment: 'Settings, the Wardrobe section', framing: await shoot(page, join(OUT, 'g3', name)) });
  }
  await page.keyboard.press('Escape');
  await page.locator('dialog.nd-sheet').waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});

  // A dog fond of food comes to sit hopefully in front of the player when Care opens: give it time to arrive.
  await page.getByTestId('care-open').tap();
  await page.getByTestId('care-food').waitFor();
  await sleep(4000);
  shots.push({ file: `g3/care-drawer-${size}.png`, moment: 'Care drawer open, 4 s later', framing: await shoot(page, join(OUT, 'g3', `care-drawer-${size}.png`)) });
  await page.getByTestId('care-food').tap();
  await page.getByTestId(`food-${FOOD}`).waitFor();
  await sleep(1500);
  shots.push({ file: `g3/care-food-picker-${size}.png`, moment: 'food choice open (in place of the four buttons)', framing: await shoot(page, join(OUT, 'g3', `care-food-picker-${size}.png`)) });
  await page.close();
  return shots;
}

async function waitForOpenEyes(page) {
  await page.waitForFunction(() => window.ninchendogsDev.snapshot().dogs.every(({ drawn }) =>
    drawn && drawn.blink === null && drawn.eyesOpen.seconds > 0.3));
}

/** A fresh running greeting for each subject so the same tap can be checked again. */
async function captureCloseUp(context) {
  const shots = [];
  let count = 1;
  for (let i = 0; i < count; i++) {
    const page = await openHome(context, G3_OPTION);
    await page.waitForFunction(() => window.ninchendogsDev.snapshot().simTime >= 6);
    await sleep(READ_MS);
    // The framing rows follow model load order, which can change on a fresh visit.
    const order = await page.evaluate(() => window.ninchendogsDev.snapshot().order);
    if (!i) count = order.length;
    const subject = (await readFraming(page)).find(row => row.dog === order[i]);
    if (count < 2 || order.length !== count || !subject) throw new Error('Wait for the full home before capturing.');
    const { dog, box } = subject;
    await page.touchscreen.tap(centre(box).x, box.top * 0.45 + box.bottom * 0.55);
    const back = page.getByTestId('close-up-back');
    await back.waitFor({ timeout: 5000 });
    await page.getByTestId(`dog-pet-${dog}`).waitFor({ state: 'attached', timeout: 5000 });
    await sleep(2500);
    await waitForOpenEyes(page);
    const file = `g20/entry-${i + 1}.png`;
    shots.push({ file, subject: i + 1, framing: await shoot(page, join(OUT, file)) });
    await back.tap();
    await page.getByTestId('care-open').waitFor({ timeout: 5000 });
    await page.close();
  }
  await writeFile(join(OUT, 'g20', 'INDEX.json'), JSON.stringify({
    gate: 'G20', size: '390x844', scale: SCALE, quality: 'balanced', seed: 7, shots,
  }, null, 2) + '\n');
}

async function captureWardrobe(context) {
  const shots = [];
  for (const [width, height, text] of [[390, 844, 100], [320, 640, 200]]) {
    let count = 1;
    for (let i = 0; i < count; i++) {
      const page = await openHome(context, G3_OPTION);
      try {
        await page.setViewportSize({ width, height });
        await page.addStyleTag({ content: `html { font-size: ${text}% !important; }` });
        await page.evaluate(() => document.fonts.ready);
        const order = await page.evaluate(() => window.ninchendogsDev.snapshot().order);
        if (!i) count = order.length;
        if (count < 2 || order.length !== count) throw new Error('Wait for the full home before capturing.');
        await page.waitForFunction(() => window.ninchendogsDev.snapshot().simTime >= 3.7);
        await page.getByTestId(`dog-close-up-${order[i]}`).press('Enter');
        await page.getByTestId('close-up-back').waitFor({ timeout: 5000 });
        const icon = page.getByTestId('close-up-wardrobe');
        if (!await icon.count()) continue;
        const take = async (view) => {
          await waitForOpenEyes(page);
          const file = `g20/${view}-${i + 1}-${width}.png`;
          shots.push({ file, subject: i + 1, width, height, text, framing: await shoot(page, join(OUT, file)) });
        };
        await sleep(2400);
        await take('bar');
        await icon.tap();
        await page.getByTestId('wardrobe-seasonal').waitFor();
        await sleep(2400);
        await take('choices');
        await page.getByTestId('wardrobe-back').tap();
        await page.getByTestId('close-up-back').tap();
        await page.getByTestId('care-open').waitFor({ timeout: 5000 });
      } finally {
        await page.close();
      }
    }
  }
  if (!shots.length) throw new Error('Choose a home with outfits for the Wardrobe comparison.');
  await writeFile(join(OUT, 'g20', 'WARDROBE.json'), JSON.stringify({
    gate: 'G20', scale: SCALE, quality: 'balanced', seed: 7, shots,
  }, null, 2) + '\n');
}

async function main() {
  const profile = await mkdtemp(join(tmpdir(), 'ninchendogs-capture-'));
  const shots = [];
  let g3 = [];
  let renderer = null;
  let browserVersion = null;
  try {
    for (const size of SIZES) {
      const context = await chromium.launchPersistentContext(join(profile, sizeName(size)), {
        channel: 'chrome',
        headless: true,
        viewport: { width: size.width, height: size.height },
        deviceScaleFactor: SCALE,
        isMobile: true,
        hasTouch: true,
      });
      browserVersion ??= context.browser()?.version() ?? null;
      try {
          if (args.wardrobe) return await captureWardrobe(context);
          if (CLOSE) return await captureCloseUp(context);
        for (const option of OPTIONS) {
          const page = await openHome(context, option);
          renderer ??= await page.evaluate(() => {
            const gl = document.createElement('canvas').getContext('webgl2');
            const info = gl?.getExtension('WEBGL_debug_renderer_info');
            return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : null;
          });
          const settle = await waitUntilSettled(page);
          const settledFile = `${option}-${sizeName(size)}-settled.png`;
          const settledFraming = await shoot(page, join(OUT, 'g2', settledFile));
          shots.push({
            file: `g2/${settledFile}`, option, size: sizeName(size), moment: 'settled', settled: settle.settled, waitedMs: settle.waitedMs,
            dogOffScreen: offScreen(settledFraming, size), dogs: settledFraming,
          });
          const care = await serveAndWait(page);
          const careFile = `${option}-${sizeName(size)}-care.png`;
          const careFraming = await shoot(page, join(OUT, 'g2', careFile));
          shots.push({
            file: `g2/${careFile}`, option, size: sizeName(size), moment: 'care', eating: care.eating, waitedMs: care.waitedMs,
            dogOffScreen: offScreen(careFraming, size), dogs: careFraming,
          });
          const nap = await napTime(page);
          const napFile = `${option}-${sizeName(size)}-nap.png`;
          const napFraming = await shoot(page, join(OUT, 'g2', napFile));
          shots.push({
            file: `g2/${napFile}`, option, size: sizeName(size), moment: 'nap', everyDogNappedJustBefore: nap.settled, waitedMs: nap.waitedMs,
            dogOffScreen: offScreen(napFraming, size), dogs: napFraming,
          });
          console.log(`${option} at ${sizeName(size)}: ${settledFraming.map((d) => `${d.dog} ${Math.round(d.heightPx)} px`).join(', ')}`);
          await page.close();
        }
        if (size.width === 390) g3 = await captureG3(context);
      } finally {
        await context.close();
      }
    }
  } finally {
    await rm(profile, { recursive: true, force: true });
  }

  /** The mean standing height per dog, option and size, over the settled and care moments. */
  const summary = {};
  for (const shot of shots.filter((s) => s.moment !== 'nap')) {
    const bySize = (summary[shot.size] ??= {});
    const byOption = (bySize[shot.option] ??= {});
    for (const dog of shot.dogs) (byOption[dog.dog] ??= []).push(dog.heightPx);
  }
  for (const bySize of Object.values(summary)) {
    for (const byOption of Object.values(bySize)) {
      for (const [dog, heights] of Object.entries(byOption)) {
        byOption[dog] = Math.round(heights.reduce((sum, h) => sum + h, 0) / heights.length);
      }
    }
  }

  const common = {
    captured: new Date().toISOString(),
    server: `${BASE} (vite preview of the production build)`,
    browser: `Chrome ${browserVersion ?? 'unknown'}, headless, throwaway profile, mobile emulation with touch`,
    renderer,
    deviceScaleFactor: SCALE,
    setup: [
      CAMERA.decided
        ? `Dev mode on (?dev=1) for the framing line; the home.camera gate is decided (${CAMERA.decided}), the only framing the game has.`
        : 'Dev mode on (?dev=1); the home.camera gate override set per shot, as on the owner\'s phone.',
      'First-run hints marked as seen, and the Dev button and panel hidden, so only the home shows.',
      'Balanced quality, running clock, room choice.',
    ],
  };
  const g2Index = join(OUT, 'g2', 'INDEX.json');
  const earlier = earlierComparison(await readFile(g2Index, 'utf8').then(JSON.parse).catch(() => null));
  await writeFile(g2Index, `${JSON.stringify({
    gate: 'G2',
    what: `The home at ${CAMERA.decided ? 'the decided home.camera option' : 'each home.camera option'}, after the greeting settles, mid-care (food served from the Care drawer, dogs at the bowls) and at nap time (each dog in its own nap spot).`,
    provisional: CAMERA.provisional,
    ...(CAMERA.decided ? { decided: CAMERA.decided } : {}),
    notes: Object.fromEntries(OPTIONS.filter((option) => NOTES[option]).map((option) => [option, NOTES[option]])),
    ...common,
    sizes: SIZES.map((size) => ({ size: sizeName(size), is: size.label })),
    measure: 'heightPx: the dog\'s standing height (its pack\'s heightM) at its spot, projected by the live camera, in CSS px. box: the posed body\'s projected bounding box in CSS px from the top left. dogOffScreen: any box past a screen edge. Read from the dev Gates tab within a second of each shot. meanHeightPx averages the settled and care shots.',
    food: FOOD,
    meanHeightPx: summary,
    shots,
    ...(earlier ? { earlier } : {}),
  }, null, 2)}\n`);
  // Shots already in g3/ that this run did not retake (the dog's card from the 2026-12-15 round,
  // removed since): kept as the record of that round, and listed so no file sits there unindexed.
  const retaken = new Set(g3.map((shot) => shot.file));
  const earlierG3 = (await readdir(join(OUT, 'g3')))
    .filter((name) => name.endsWith('.png') && !retaken.has(`g3/${name}`))
    .sort()
    .map((name) => `g3/${name}`);
  await writeFile(join(OUT, 'g3', 'INDEX.json'), `${JSON.stringify({
    gate: 'G3',
    what: 'The home a moment after a tap on each dog (nothing opens), the Wardrobe section in Settings, and the Care drawer with its food picker, on a 390x844 phone.',
    camera: G3_OPTION,
    ...common,
    shots: g3,
    earlier: {
      note: 'Kept from earlier captures and not retaken by this run (such as the dog\'s card from the 2026-12-15 G3 round, removed on 2026-12-17); the INDEX.json in git history describes how each was taken.',
      files: earlierG3,
    },
  }, null, 2)}\n`);
}

/**
 * From the index a run is about to replace: the shots of framings the game no longer offers, with
 * their notes and heights, so files this run does not overwrite stay listed. An index that already
 * carries them passes them on unchanged.
 */
function earlierComparison(previous) {
  if (!previous) return undefined;
  if (previous.earlier) return previous.earlier;
  const shots = (previous.shots ?? []).filter((shot) => !OPTIONS.includes(shot.option));
  if (shots.length === 0) return undefined;
  const kept = new Set(shots.map((shot) => shot.option));
  const only = (byOption) => Object.fromEntries(Object.entries(byOption ?? {}).filter(([option]) => kept.has(option)));
  return {
    note: 'Captured while G2 was open, to compare the framings; the game no longer has these.',
    ...(previous.decidedNote ? { decidedNote: previous.decidedNote } : {}),
    captured: previous.captured,
    notes: only(previous.notes),
    meanHeightPx: Object.fromEntries(Object.entries(previous.meanHeightPx ?? {}).map(([size, byOption]) => [size, only(byOption)])),
    heldBack: (previous.heldBack ?? []).filter((line) => [...kept].some((option) => line.startsWith(option))),
    shots,
  };
}

await main();
