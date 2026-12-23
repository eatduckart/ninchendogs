/**
 * A long, quiet visit: a little care every few seconds. NINCHENDOGS_NIGHT_MINUTES sets how long
 * (2 by hand, 20 in night.yml). Memory and frame times are written down and not judged, because
 * a machine without a graphics card draws every frame in software.
 */
import type { CDPSession } from '@playwright/test';
import {
  callOver, drink, expect, expectEveryDog, expectKept, expectLively, meal, openHome, pageErrors, phaseOf, report,
  snapshot, stroke, tally, test, toss,
} from './home';

const MINUTES = Number(process.env.NINCHENDOGS_NIGHT_MINUTES) || 2;
/** How often the visit is looked at closely. */
const LOOK_MS = Math.min(60_000, (MINUTES * 60_000) / 4);

/** Megabytes of script memory after a collection, and page elements. Only Chromium can tell. */
async function memory(input: CDPSession): Promise<{ mb: number; elements: number }> {
  await input.send('HeapProfiler.collectGarbage');
  const { metrics } = await input.send('Performance.getMetrics');
  const read = (name: string): number => metrics.find((m) => m.name === name)?.value ?? 0;
  return { mb: Math.round(read('JSHeapUsedSize') / 1e5) / 10, elements: read('Nodes') };
}

test(`${MINUTES} minutes of light play stay lively and answer every tap`, async ({ page, site, browserName }) => {
  test.setTimeout((MINUTES + 10) * 60_000);
  const errors = pageErrors(page);
  await openHome(page, site);
  await expectLively(page);
  const input = browserName === 'chromium' ? await page.context().newCDPSession(page) : null;
  await input?.send('Performance.enable');
  await page.evaluate(() => {
    const frames: number[] = [];
    window.nightFrames = frames;
    let last = performance.now();
    const frame = (now: number): void => {
      frames.push(now - last);
      last = now;
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });

  const start = Date.now();
  // A stroke is counted at once, and no three deeds in a row are without one.
  const deeds = [() => stroke(page, 0), () => meal(page), () => callOver(page), () => stroke(page, 1), () => toss(page), () => drink(page)];
  let done = 0;
  let nextLook = start + LOOK_MS;
  let counted = await tally(page);
  let before = await snapshot(page);
  const heap: number[] = [];
  while (Date.now() < start + MINUTES * 60_000) {
    await deeds[done % deeds.length]();
    done += 1;
    // Care closes its drawer after a choice, so the room is clear for the next one.
    await expect(page.getByTestId('care-food')).toHaveCount(0);
    await page.waitForTimeout(6000);
    if (Date.now() < nextLook) continue;
    nextLook += LOOK_MS;

    await expect(phaseOf(page)).toHaveAttribute('data-phase', 'ready');
    await expectEveryDog(page);
    await expectLively(page);
    const now = await snapshot(page);
    now.dogs.forEach((dog, i) => {
      const was = before.dogs[i];
      expect(dog.actionStartedAt !== was.actionStartedAt || Math.hypot(dog.pos.x - was.pos.x, dog.pos.z - was.pos.z) > 0.05,
        `dog ${i + 1} of ${now.dogs.length} has been up to something`).toBe(true);
    });
    const kept = await tally(page);
    expectKept(kept, counted);
    expect(kept.flat().reduce((a, b) => a + b, 0), 'care is still being counted').toBeGreaterThan(counted.flat().reduce((a, b) => a + b, 0));
    const frames = (await page.evaluate(() => window.nightFrames!.splice(0))).sort((a, b) => a - b);
    const at = (share: number): number => Math.round(frames[Math.floor((frames.length - 1) * share)] ?? 0);
    const used = input ? await memory(input) : null;
    if (used) heap.push(used.mb);
    report(`${Math.round((Date.now() - start) / 6000) / 10} min: ${Math.round(now.simTime - before.simTime)} s of play, `
      + `frames ${at(0.5)} ms usual, ${at(0.95)} ms at 95 in 100, ${at(1)} ms longest`
      + (used ? `; ${used.mb} MB in use, ${used.elements} elements` : ''));
    before = now;
    counted = kept;
  }
  if (heap.length > 1) report(`memory in use went from ${heap[0]} to ${heap.at(-1)} MB, ${Math.max(...heap)} at most`);

  // The page still answers a tap at the end of it all.
  await page.getByTestId('care-open').tap();
  await expect(page.getByTestId('care-food')).toBeVisible();
  await page.getByTestId('care-open').tap();
  await expect(page.getByTestId('care-food')).toHaveCount(0);
  expect(await page.evaluate(() => window.night.phases)).not.toContain('retry');
  report(`${done} small kindnesses, and ${counted.flat().reduce((a, b) => a + b, 0)} counts kept`);
  expect(errors).toEqual([]);
});
