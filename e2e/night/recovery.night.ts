/** A quick reload after care, two tabs, a hidden page, a fold, a turn, and graphics that go away. */
import type { Page } from '@playwright/test';
import {
  afterReload, CARE, careCounted, DRINK, expect, expectCalmRetry, expectEveryDog, expectHome, expectKept, expectLively, LOAD,
  MEAL, openHome, pageErrors, petButtons, phaseOf, playOn, pourSoon, report, snapshot, STROKE, stroke, tally, test, total, tryAgain, type Tally,
} from './home';

// No offline copy in these cases, so a held or shared file is the page's own request.
test.use({ serviceWorkers: 'block' });

/** Whether the watched count has risen. A page on its way out cannot answer, and that is a yes too. */
const isCounted = (page: Page): Promise<boolean> =>
  page.evaluate(() => sessionStorage.getItem('night.counted') !== null).catch(() => true);

/** A dog busy with something of its own leaves the water for later, so it is poured again now and then. */
async function pourUntilCounted(page: Page): Promise<void> {
  for (let pours = 0; pours < 8; pours++) {
    for (let i = 0; i < 20; i++) {
      if (await isCounted(page)) return;
      await page.waitForTimeout(500);
    }
    try {
      await pourSoon(page);
    } catch (error) {
      // The reload can come between the two taps, and then the drink was counted already.
      if (!(await isCounted(page))) throw error;
    }
  }
}

/** Reloads the page `wait` ms after the care is counted, and reads what the page had counted and what it kept. */
async function reloadAfter(page: Page, care: (typeof CARE)[number], wait: number): Promise<{ counted: Tally; kept: Tally }> {
  await tally(page);
  await afterReload(page, async () => {
    await page.evaluate(([column, ms]) => window.night.reloadOnceCounted(column, ms), [care.column, wait]);
    await care.give(page);
    if (care === DRINK) await pourUntilCounted(page);
  });
  const counted = await page.evaluate(() => JSON.parse(sessionStorage.getItem('night.counted')!) as Tally);
  expect(total(counted, care.column)).toBeGreaterThan(0);
  await expectHome(page);
  const kept = await tally(page);
  report(`${care.name}, reload after ${wait} ms: ${total(counted, care.column)} counted, ${total(kept, care.column)} kept`);
  return { counted, kept };
}

/** As quick as a player can be: half a second between a count and the reload, and a little more. */
const WAITS = [500, 1500];

for (const care of CARE) {
  for (const wait of WAITS) {
    test(`${care.name} is still counted after a reload ${wait} ms later`, async ({ page, site }) => {
      const errors = pageErrors(page);
      if (care.playFirst > 0) {
        // Drawn in software, those minutes can take far longer than the clock says.
        test.setTimeout(1_200_000);
        await page.clock.install();
      }
      await openHome(page, site);
      if (care.playFirst > 0) await playOn(page, care.playFirst);
      const { counted, kept } = await reloadAfter(page, care, wait);
      expectKept(kept, counted);
      expect(errors).toEqual([]);
    });
  }
}

// The device write takes two or three frames after a count, and a reload inside them can come before
// it: under 5 ms with a graphics card, about 200 ms at ten frames a second. No player is that quick,
// so these write down whether the newest stroke was kept and insist only on what was there before.
for (const wait of [0, 100]) {
  test(`a reload ${wait} ms after a stroke keeps everything from before it`, async ({ page, site }) => {
    const errors = pageErrors(page);
    await openHome(page, site);
    const before = await careCounted(page, STROKE);
    // Long enough for that stroke to end and to reach the device.
    await page.waitForTimeout(3000);
    const { kept } = await reloadAfter(page, STROKE, wait);
    expectKept(kept, before);
    expect(errors).toEqual([]);
  });
}

test('two quick reloads, the second while the home still loads, keep every count and every dog', async ({ page, site }) => {
  const errors = pageErrors(page);
  await openHome(page, site);
  await careCounted(page, STROKE);
  await careCounted(page, MEAL);
  const counted = await tally(page);
  await page.waitForTimeout(1000);
  await page.reload({ waitUntil: 'commit' });
  await expect(phaseOf(page)).toHaveAttribute('data-phase', 'loading', { timeout: 30_000 });
  await page.reload();
  await expectHome(page);
  expectKept(await tally(page), counted);
  await expectLively(page);
  expect(errors).toEqual([]);
});

test('care in two open tabs is all counted', async ({ page, context, site }) => {
  const other = await context.newPage();
  const errors = pageErrors(page, other);
  await openHome(page, site);
  await openHome(other, site);
  // One dog's strokes come only from one tab, so what each tab saw can be checked on its own.
  const strokesIn = async (tab: Page, dog: number): Promise<number> => {
    for (let i = 0; i < 3; i++) {
      const before = (await tally(tab))[dog][0];
      await stroke(tab, dog);
      await expect.poll(async () => (await tally(tab))[dog][0], { message: 'the stroke is counted', timeout: 60_000 }).toBeGreaterThan(before);
      // A new stroke starts only once the last one has ended.
      await tab.waitForTimeout(2500);
    }
    return (await tally(tab))[dog][0];
  };
  const seen = await Promise.all([strokesIn(page, 0), strokesIn(other, 1)]);
  expect(Math.min(...seen)).toBeGreaterThanOrEqual(3);
  await other.close();
  await page.reload();
  await expectHome(page);
  const kept = await tally(page);
  report(`two tabs: ${seen.join(' and ')} strokes counted, ${kept[0][0]} and ${kept[1][0]} kept`);
  expect(kept[0][0]).toBeGreaterThanOrEqual(seen[0]);
  expect(kept[1][0]).toBeGreaterThanOrEqual(seen[1]);
  expect(errors).toEqual([]);
});

// The engines keep a test's page in view, so the page is told it is hidden the way a phone tells it.
test('play stands still while the page is hidden and goes on when it returns', async ({ page, site }) => {
  const errors = pageErrors(page);
  await openHome(page, site);
  await expectLively(page);
  const counted = await careCounted(page, STROKE);
  await page.evaluate(() => window.night.hide(true));
  const away = await snapshot(page);
  await page.waitForTimeout(8000);
  const back = await snapshot(page);
  expect(back.tick, 'no step runs while nobody can see it').toBe(away.tick);
  expect(back.dogs.map((dog) => dog.pos)).toEqual(away.dogs.map((dog) => dog.pos));
  await page.evaluate(() => window.night.hide(false));
  await expectLively(page);
  // A phone may close a hidden page without a word, so the care has to be on the device by now.
  await page.evaluate(() => window.night.hide(true));
  await page.waitForTimeout(500);
  await page.reload();
  await expectHome(page);
  expectKept(await tally(page), counted);
  expect(errors).toEqual([]);
});

const PHONE = { width: 390, height: 844 };
const UNFOLDED = { width: 884, height: 1104 };

/** The room fills the screen it has now, sharp and with every dog in it. */
async function expectFills(page: Page, { width, height }: { width: number; height: number }): Promise<void> {
  await expect.poll(() => page.evaluate(() => {
    const stage = document.querySelector('canvas#stage') as HTMLCanvasElement;
    const box = stage.getBoundingClientRect();
    return { left: box.left, top: box.top, width: Math.round(box.width), height: Math.round(box.height), steady: Math.abs(stage.width / stage.height - box.width / box.height) < 0.02 };
  }), { message: 'the room fills the screen', timeout: 20_000 }).toEqual({ left: 0, top: 0, width, height, steady: true });
  await expectEveryDog(page);
}

test('a fold and back while playing keeps the whole room', async ({ page, site }) => {
  const errors = pageErrors(page);
  await openHome(page, site);
  await expectFills(page, PHONE);
  for (const size of [UNFOLDED, PHONE, UNFOLDED, PHONE]) {
    await page.setViewportSize(size);
    await expectFills(page, size);
    await expectLively(page);
  }
  expect(await page.evaluate(() => window.night.phases.filter((phase) => phase === 'ready'))).toHaveLength(1);
  await careCounted(page, STROKE);
  expect(errors).toEqual([]);
});

for (const [name, last] of [['a fold', UNFOLDED], ['a fold and back', PHONE]] as const) {
  test(`${name} while the home loads still brings the whole room`, async ({ page, site }) => {
    const errors = pageErrors(page);
    const sofa = site.hold(/^\/props\/sofa\.glb$/, 1000);
    await page.goto(`${site.url}/?dev=1`);
    await sofa.asked;
    await page.setViewportSize(UNFOLDED);
    await page.waitForTimeout(300);
    if (last === PHONE) await page.setViewportSize(PHONE);
    await expect(phaseOf(page)).toHaveAttribute('data-phase', 'loading');
    sofa.release();
    await expectHome(page);
    await expectFills(page, last);
    await expectLively(page);
    expect(errors).toEqual([]);
  });
}

test('a phone held sideways rests, and play goes on when it turns back', async ({ page, site }) => {
  const errors = pageErrors(page);
  await openHome(page, site);
  test.skip(!(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)),
    'This engine does not call its screen a touch screen here, so the turn-back note has nothing to show for.');
  await page.setViewportSize({ width: 844, height: 390 });
  const note = page.getByTestId('rotate-overlay');
  await expect(note).toBeVisible();
  const turned = await snapshot(page);
  await page.waitForTimeout(3000);
  expect((await snapshot(page)).tick, 'no step runs behind the note').toBe(turned.tick);
  await page.setViewportSize(PHONE);
  await expect(note).toHaveCount(0);
  await expectFills(page, PHONE);
  await expectLively(page);
  await careCounted(page, STROKE);
  expect(errors).toEqual([]);
});

/** The graphics go away, as they do when a phone runs short of memory. Gives the page's time then. */
const loseGraphics = (page: Page): Promise<number> => page.evaluate(() => {
  const stage = document.querySelector('canvas#stage') as HTMLCanvasElement;
  stage.getContext('webgl2')!.getExtension('WEBGL_lose_context')!.loseContext();
  return Date.now();
});

/** The home loads again by itself at most this often, and this many times a visit (src/shell/game.ts). */
const SELF_RETRY_GAP_MS = 60_000;
const SELF_RETRIES = 3;

test('graphics that go away come back by themselves once a minute, and otherwise with Try again', async ({ page, site }) => {
  const errors = pageErrors(page);
  await openHome(page, site);
  const counted = await careCounted(page, STROKE);
  let lastWent = -Infinity;
  for (let times = 0; ; times++) {
    const passed = (await page.evaluate(() => Date.now())) - lastWent;
    // Close to the minute either answer would be right, so go past it.
    if (Math.abs(passed - SELF_RETRY_GAP_MS) < 5000) await page.waitForTimeout(10_000);
    const wentAt = await loseGraphics(page);
    // Within the minute, or after enough of them, the game leaves the next load to the player.
    if (wentAt - lastWent < SELF_RETRY_GAP_MS || times === SELF_RETRIES) break;
    lastWent = wentAt;
    await expect.poll(() => page.evaluate(() => window.night.phases.filter((phase) => phase === 'ready').length),
      { message: 'the home comes back by itself', timeout: LOAD }).toBe(times + 2);
    await expectEveryDog(page);
    if (times === 0) await expectLively(page);
    report(`graphics: back by itself, ${Math.round(((await page.evaluate(() => Date.now())) - wentAt) / 1000)} s after they went`);
  }
  await expectCalmRetry(page, 10_000);
  await page.waitForTimeout(5000);
  await expectCalmRetry(page, 1000);
  await tryAgain(page);
  await expectLively(page);
  expectKept(await tally(page), counted);
  await careCounted(page, STROKE);
  expect(errors).toEqual([]);
});

test('graphics that go away while the home loads lead to the calm retry, and Try again works', async ({ page, site }) => {
  const errors = pageErrors(page);
  const sofa = site.hold(/^\/props\/sofa\.glb$/, 1000);
  await page.goto(`${site.url}/?dev=1`);
  // The engine starts before the first model is asked for, so the stage has its graphics by now.
  await sofa.asked;
  await loseGraphics(page);
  await expectCalmRetry(page, 20_000);
  expect(await petButtons(page).count()).toBe(0);
  sofa.release();
  await tryAgain(page);
  await expectLively(page);
  expect(errors).toEqual([]);
});
