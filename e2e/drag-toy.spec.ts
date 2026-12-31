import { expect, test, type Page } from '@playwright/test';
import { gateValue } from '../src/config/gates';
import type { DevReadout } from '../src/dev/snapshot';
import { fitFarFraming, projectToScreen } from '../src/scenes/home/camera';
import { homeFor } from '../src/scenes/home/roomSize';
import type { Vec3 } from '../src/sim/types';

test.use({ serviceWorkers: 'block', trace: 'off', screenshot: 'off' });

// This lane stays clear from the hand through the next turns, even on a slow touch run.
const target = { x: -0.16, y: 0, z: -0.37 };

async function restingToy(page: Page) {
  test.skip(test.info().project.name !== 'phone', 'Exercise the touch path on one narrow screen.');
  const width = 360, height = 780;
  await page.setViewportSize({ width, height });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    // The lane above is one of the usual room, without pieces, whatever is decided about either.
    localStorage.setItem('ninchendogs.gates.v1', JSON.stringify({ 'play.dragToss': 'drag', 'home.arrange': 'off', 'home.room': 'today' }));
    localStorage.setItem('ninchendogs.hints.v1', JSON.stringify(['pet', 'care', 'install-ios']));
  });
  await page.goto('/?dev=1&seed=11');
  await expect(page.getByTestId('care-open')).toBeVisible({ timeout: 150_000 });
  await page.waitForFunction(() => (window.ninchendogsDev?.snapshot().simTime ?? 0) >= 7.25);

  // Reduced motion keeps the whole floor still. Use the positions the game actually drew.
  const aspect = width / height;
  // The room this page shows: its own stored choice, or else the one in force.
  const stored = await page.evaluate(() => (JSON.parse(localStorage.getItem('ninchendogs.gates.v1') ?? '{}') as Record<string, string>)['home.room']);
  const room = stored ?? gateValue('home.room', false);
  const fit = fitFarFraming(aspect, homeFor({ 'home.room': room === 'wider' ? 'wider' : 'today' }));
  const touch = (point: Vec3) => {
    const { x, y } = projectToScreen(fit, aspect, point);
    return [{ x: x * width, y: y * height, id: 0 }];
  };
  const snapshot = () => page.evaluate(() => (window.ninchendogsDev as DevReadout).snapshot());
  const input = await page.context().newCDPSession(page);
  const before = await snapshot();
  const toy = before.toys[0];
  expect(toy.state).toBe('resting');
  const checkFlight = async () => {
    const flight = await page.waitForFunction(id => window.ninchendogsDev?.snapshot().toys.find(t => t.id === id)?.flight, toy.id);
    const arc = (await flight.jsonValue())!;
    expect(projectToScreen(fit, aspect, { ...arc.from, y: arc.height }).y).toBeGreaterThanOrEqual(1);
    expect(arc.arc).toBeGreaterThan(0);
    expect(arc.to.x).toBeCloseTo(target.x, 2);
    expect(arc.to.z).toBeCloseTo(target.z, 2);
  };
  return { input, touch, toy, before, snapshot, checkFlight };
}

test('a drag from a resting toy goes across the room and follows the lift', async ({ page }) => {
  const { input, touch, toy, before, snapshot, checkFlight } = await restingToy(page);
  const inHand = () => page.waitForFunction(id =>
    window.ninchendogsDev?.snapshot().toys.find(t => t.id === id)?.drawn === null, toy.id, { timeout: 8_000 });
  const start = touch(toy.drawn!);
  await input.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: start });
  await input.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...start[0], x: start[0].x + 9 }] });
  const movedAt = (await snapshot()).drawnSimTime;
  expect(movedAt).not.toBeNull();
  await page.waitForFunction(t => (window.ninchendogsDev?.snapshot().drawnSimTime ?? 0) > t, movedAt!);
  expect((await snapshot()).toys[0].drawn).toEqual(toy.drawn);
  await input.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...start[0], x: start[0].x + 20 }] });
  await inHand();
  await input.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
  await page.waitForFunction(id => window.ninchendogsDev?.snapshot().toys.find(t => t.id === id)?.drawn, toy.id, { timeout: 8_000 });
  expect((await snapshot()).toys[0].drawn).toEqual(toy.drawn);
  await input.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: touch(toy.drawn!) });
  await input.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: touch(before.dogs[0].drawn!.gaze.headAt) });
  await inHand();
  const during = await snapshot();
  expect(during.dogs.some(d => d.petting)).toBe(false);
  expect(during.toys[0].state).toBe('resting');
  await input.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: touch(target) });
  // Let the finger settle here so this checks a precise lift, independent of the speed of the drag.
  const settledAt = (await snapshot()).drawnSimTime;
  expect(settledAt).not.toBeNull();
  await page.waitForFunction(t => (window.ninchendogsDev?.snapshot().drawnSimTime ?? 0) >= t + 0.15, settledAt!);
  await input.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await checkFlight();
});

test('a quick flick reaches the same clear spot from 60 cm short', async ({ page }) => {
  const { input, touch, toy, checkFlight } = await restingToy(page);
  const [lift] = touch({ ...target, x: target.x + 0.6 });
  // Give the touch its own times in seconds so slow draws cannot turn a flick into a rest.
  const start = Date.now() / 1000 - 1;
  await input.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: touch(toy.drawn!), timestamp: start });
  for (const i of [0, 1, 2]) {
    await input.send('Input.dispatchTouchEvent', {
      type: 'touchMove', touchPoints: [{ ...lift, x: lift.x + (2 - i) * 40 }], timestamp: start + 0.2 + i * 0.02,
    });
  }
  await input.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [], timestamp: start + 0.25 });
  await checkFlight();
});
