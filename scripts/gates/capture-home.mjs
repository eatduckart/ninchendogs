/**
 * Captures the home for gate G2 (how the home is framed) and the G3 controls, from the production
 * build in installed Chrome with a throwaway profile.
 *
 * For every option of the `home.camera` gate switch and every screen size: one shot once the dogs
 * have come over, said hello and settled, one mid-care (food served, the dogs at the bowls), and one
 * at nap time (each dog made ready for a rest from dev mode's State tab, then settled in its own nap
 * spot: the sofa's seat, the sunbeam). Each shot records whether any dog's body ran off the screen.
 * Dev mode's per-device gate override picks the framing, as it would on the owner's phone; the
 * first-run hints are marked as seen and the Dev button is hidden, so only the home shows. Each
 * shot records how tall each dog stands on screen in CSS px, read from the dev Gates tab's
 * framing line (the pack's standing height at the dog's spot, projected by the live camera).
 * At 390x844 it also takes, for G3, the home a moment after a real tap on each dog (a tap opens
 * nothing; the dog notices), the Wardrobe section in Settings (where outfits live, open at G3), and the
 * open Care drawer and its food choice, a few seconds after each opens so a dog that comes over
 * hopefully is in the shot.
 *
 * Usage, with the build served on a free port in 5320 to 5399:
 *   npm run build
 *   npx vite preview --host 127.0.0.1 --port 5360 --strictPort
 *   node scripts/gates/capture-home.mjs --base http://127.0.0.1:5360 --out artifacts
 *
 * Writes <out>/g2/<option>-<size>-<moment>.png, <out>/g2/INDEX.json, <out>/g3/*.png and
 * <out>/g3/INDEX.json. Nothing here names a dog: dogs are found through the page's shared
 * selectors and the framing line, by their ids.
 */
/* global document -- the page functions below run in the browser */
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';
import { GATE_SWITCHES } from '../../src/config/gates.ts';

const { values: args } = parseArgs({
  options: {
    base: { type: 'string', default: 'http://127.0.0.1:5360' },
    out: { type: 'string', default: 'artifacts' },
    food: { type: 'string', default: 'salmon' },
    scale: { type: 'string', default: '2' },
  },
});

const BASE = args.base.replace(/\/$/, '');
const OUT = resolve(args.out);
/** A special food, so even a particular eater comes over for it. */
const FOOD = args.food;
const SCALE = Number(args.scale);
const SIZES = [
  { width: 390, height: 844, label: 'a phone' },
  { width: 884, height: 1104, label: 'a large foldable, unfolded' },
];
const CAMERA = GATE_SWITCHES.find((sw) => sw.key === 'home.camera');
if (!CAMERA) throw new Error('The home.camera gate switch is not in src/config/gates.ts.');
const OPTIONS = CAMERA.options.map((option) => option.id);
const G3_OPTION = CAMERA.decided ?? CAMERA.provisional;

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

/** Opens a fresh page in dev mode with the camera option chosen, and waits for the home. */
async function openHome(context, option) {
  const page = await context.newPage();
  await page.addInitScript(({ gatesKey, hintsKey, camera, hints }) => {
    localStorage.setItem(gatesKey, JSON.stringify({ 'home.camera': camera }));
    localStorage.setItem(hintsKey, JSON.stringify(hints));
  }, { gatesKey: GATES_KEY, hintsKey: HINTS_KEY, camera: option, hints: SEEN_HINTS });
  await page.goto(`${BASE}/?dev=1`);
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
  await mkdir(join(file, '..'), { recursive: true });
  await page.screenshot({ path: file });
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
  for (const { dog } of dogs) {
    // A real tap on the dog where it stands: the gesture layer sends it to the dogs, and nothing
    // opens over the scene. The shot is a moment later, as the dog notices.
    const now = (await readFraming(page)).find((row) => row.dog === dog);
    if (!now) continue;
    const { x, y } = centre(now.box);
    await page.touchscreen.tap(x, y);
    await sleep(900);
    const panels = await page.locator('#app [role="dialog"], #app dialog[open]').count();
    const name = `tap-${dog}-${size}.png`;
    shots.push({ file: `g3/${name}`, moment: 'a moment after a tap on the dog (nothing opens)', dog, panelsOpen: panels, framing: await shoot(page, join(OUT, 'g3', name)), settle });
  }

  // Outfits live in Settings now (an open G3 item): the Wardrobe section, scrolled into view.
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
      'Dev mode on (?dev=1); the home.camera gate override set per shot, as on the owner\'s phone.',
      'First-run hints marked as seen, and the Dev button and panel hidden, so only the home shows.',
      'Quality setting left on auto.',
    ],
  };
  await writeFile(join(OUT, 'g2', 'INDEX.json'), `${JSON.stringify({
    gate: 'G2',
    what: 'The home at each home.camera option, after the greeting settles, mid-care (food served from the Care drawer, dogs at the bowls) and at nap time (each dog in its own nap spot).',
    provisional: CAMERA.provisional,
    notes: {
      wide: 'Fixed: the whole room, every place a dog can be in view at every size (the option used until G2 is decided).',
      close: 'Fixed, nearer and lower. On a portrait phone it cuts the sides of the room: the sofa seat (a nap spot) sits at the left edge, so a dog curled there is partly off screen, and the beds run past the edges; on the unfolded Fold everything stays in view. For comparing only.',
      follow: 'Moves gently to keep every dog in view, wherever it goes. Holds still while the dogs move about inside the frame; under reduced motion it holds one framing that fits the whole floor.',
    },
    ...common,
    sizes: SIZES.map((size) => ({ size: sizeName(size), is: size.label })),
    measure: 'heightPx: the dog\'s standing height (its pack\'s heightM) at its spot, projected by the live camera, in CSS px. box: the posed body\'s projected bounding box in CSS px from the top left. dogOffScreen: any box past a screen edge. Read from the dev Gates tab within a second of each shot. meanHeightPx averages the settled and care shots.',
    food: FOOD,
    meanHeightPx: summary,
    shots,
  }, null, 2)}\n`);
  // Shots already in g3/ that this run did not retake (the dog's card from the 2026-12-15 round,
  // removed since): kept as the record of that round, and listed so no file sits there unindexed.
  const retaken = new Set(g3.map((shot) => shot.file));
  const earlier = (await readdir(join(OUT, 'g3')))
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
      files: earlier,
    },
  }, null, 2)}\n`);
}

await main();
