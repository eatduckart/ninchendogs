/**
 * What the night cases share: a site of their own, the way into the home, the care a player
 * gives, and what the page already tells about itself: #app[data-phase], the focus-only buttons,
 * and the dev tools behind ?dev=1 (the snapshot, and the Save tab's own text for what is counted).
 * Nothing here asks for a cheat, so every count below lives in the real device save.
 */
import { expect, test as base, type BrowserContext, type Page } from '@playwright/test';
import type { DevSnapshot } from '../../src/dev/snapshot';
import { FOOD_IDS, TOY_IDS } from '../../src/game/ids';
import { en } from '../../src/strings/en';
import { NEXT_BUNDLE, PORT, TODAY_BUNDLE } from './bundles';
import { openSite, type Site } from './site';

/** A whole home, drawn in software on a busy machine. */
export const LOAD = 150_000;
/** Pets, meals, drinks, plays and bond, one row for each dog in roster order. */
export type Tally = readonly (readonly number[])[];
export const COLUMNS = ['strokes', 'meals', 'drinks', 'plays', 'bond'] as const;
export const NEXT = NEXT_BUNDLE;

interface NightPage {
  /** Every phase #app has shown since this page opened. */
  readonly phases: string[];
  /** What the save in use holds now, read from the dev Save tab. Null while there is nothing to read. */
  tally(): Promise<Tally | null>;
  /**
   * Watches one column from now on. `wait` ms after it rises the page reloads, and the counts seen
   * at the rise stay in this tab's session storage for the page that follows.
   */
  reloadOnceCounted(column: number, wait: number): Promise<void>;
  /** As a phone does when the player looks elsewhere (true) and comes back (false). */
  hide(hidden: boolean): void;
}

declare global {
  interface Window {
    night: NightPage;
    /** Set on a page about to reload. */
    nightLeaving?: boolean;
    /** Set on a page that gives a stroke: one that has reloaded since does not have it. */
    nightStroke?: boolean;
    /** How far the date has moved on, in ms (network.night.ts). */
    nightAway?: number;
    /** Frame lengths in ms since they were last read (stay.night.ts). */
    nightFrames?: number[];
  }
}

/** Runs in the page before its own scripts. */
function nightPage(): void {
  // A message and not a timer, so it still comes while a case holds the page's clock.
  const next = (): Promise<void> => new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(null);
  });
  const $ = (id: string): HTMLElement | null => document.querySelector(`[data-testid="${id}"]`);
  let order: readonly string[] = [];
  const phases: string[] = [];

  document.addEventListener('DOMContentLoaded', () => {
    // The dev tools keep reading, but nothing of theirs is over the room or takes a tap.
    const style = document.createElement('style');
    style.textContent = '#dev-tools, #dev-tools * { visibility: hidden !important; }';
    document.head.append(style);
    const app = document.getElementById('app')!;
    const note = (): void => {
      const phase = app.dataset.phase;
      if (phase && phase !== phases.at(-1)) phases.push(phase);
    };
    note();
    new MutationObserver(note).observe(app, { attributes: true, attributeFilter: ['data-phase'] });
  });

  async function tally(): Promise<Tally | null> {
    if (order.length === 0) order = window.ninchendogsDev?.snapshot().order ?? [];
    if (order.length === 0) return null;
    if (!$('dev-panel')) {
      $('dev-toggle')?.click();
      await next();
    }
    const tab = $('dev-tab-save');
    if (tab?.getAttribute('aria-selected') !== 'true') {
      tab?.click();
      await next();
    }
    const buttons = Array.from($('dev-panel')?.querySelectorAll('button') ?? []);
    buttons.find((b) => b.textContent?.trim() === 'Refresh')?.click();
    await next();
    const text = document.querySelector('#dev-tools .dev-pre')?.textContent;
    const save = text ? JSON.parse(text) as { dogs: Record<string, Record<string, number>> } | null : null;
    return save && order.map((id) => ['pets', 'meals', 'drinks', 'plays', 'bond'].map((what) => save.dogs[id]?.[what] ?? 0));
  }

  window.night = {
    phases,
    tally,
    async reloadOnceCounted(column, wait) {
      sessionStorage.removeItem('night.counted');
      const sum = (rows: Tally | null): number => (rows ?? []).reduce((all, row) => all + row[column], 0);
      const start = sum(await tally());
      void (async () => {
        for (;;) {
          const now = await tally();
          if (sum(now) > start) {
            sessionStorage.setItem('night.counted', JSON.stringify(now));
            if (wait > 0) setTimeout(() => location.reload(), wait);
            else location.reload();
            return;
          }
          await new Promise((resolve) => { setTimeout(resolve, 5); });
        }
      })();
    },
    hide(hidden) {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (hidden ? 'hidden' : 'visible') });
      document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
    },
  };
}

/** First-run cards already seen, so the room is as it is on any other day. */
const SEEN = JSON.stringify(['pet', 'care', 'install-ios']);

export const test = base.extend<{ site: Site; context: BrowserContext }>({
  // eslint-disable-next-line no-empty-pattern -- Playwright reads the fixtures a fixture needs from this pattern.
  site: async ({}, use, info) => {
    const site = await openSite(PORT + info.parallelIndex, TODAY_BUNDLE);
    await use(site);
    await site.close();
  },
  context: async ({ context }, use) => {
    await context.addInitScript(nightPage);
    await context.addInitScript((seen) => localStorage.setItem('ninchendogs.hints.v1', seen), SEEN);
    // Today's switches: dev mode otherwise starts on the January set.
    await context.addInitScript(() => {
      if (localStorage.getItem('ninchendogs.gates.v1') === null) localStorage.setItem('ninchendogs.gates.v1', '{}');
    });
    await use(context);
  },
});

/** A note for the run's plain report (playwright.night.config.ts keeps the ones that begin this way). */
export function report(line: string): void {
  console.log(`night: ${line}`);
}

/** Anything the page itself throws, by kind only: a raw message can hold an asset's address. */
export function pageErrors(...pages: Page[]): string[] {
  const errors: string[] = [];
  for (const page of pages) {
    page.on('pageerror', (error) => {
      const kind = /^\w*Error$/.test(error.name) ? error.name : 'an error';
      errors.push(kind);
      // One place in the main script, which its source map can read.
      report(`the page reported ${kind} at ${/\/index-[\w-]+\.js:(\d+:\d+)/.exec(error.stack ?? '')?.[1] ?? 'a place outside the main script'}`);
    });
  }
  return errors;
}

export const phaseOf = (page: Page) => page.locator('#app');
export const petButtons = (page: Page) => page.locator('[data-testid^="dog-pet-"]');

export async function openHome(page: Page, site: Site): Promise<void> {
  await page.goto(`${site.url}/?dev=1`);
  await expectHome(page);
}

/** The home is on screen by itself, with every dog, and nobody had to press Try again. */
export async function expectHome(page: Page, timeout = LOAD): Promise<void> {
  await expect(phaseOf(page)).toHaveAttribute('data-phase', /^(ready|retry)$/, { timeout });
  await expect(phaseOf(page), 'the home is ready').toHaveAttribute('data-phase', 'ready');
  await expectEveryDog(page);
}

/** Everyone the snapshot says is home is drawn and has a Pet button. */
export async function expectEveryDog(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const now = window.ninchendogsDev?.snapshot();
    return !!now && now.order.length > 0 && now.dogs.length === now.order.length && now.dogs.every((dog) => dog.drawn);
  }, undefined, { timeout: 30_000 });
  await expect(petButtons(page)).toHaveCount((await snapshot(page)).order.length);
}

/** The calm retry: no dog on screen, and one button to go on with. */
export async function expectCalmRetry(page: Page, timeout: number): Promise<void> {
  await expect(phaseOf(page)).toHaveAttribute('data-phase', 'retry', { timeout });
  await expect(petButtons(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: en.retry.action, exact: true })).toBeVisible();
}

export async function tryAgain(page: Page): Promise<void> {
  await page.getByRole('button', { name: en.retry.action, exact: true }).tap();
  await expectHome(page);
}

export const snapshot = (page: Page): Promise<DevSnapshot> => page.evaluate(() => window.ninchendogsDev!.snapshot());

/**
 * Play goes on, and over a few seconds every dog breathes. The snapshot tells the breath shape. A model
 * without one breathes through its chest bone, which carries the head, so there the head has to move.
 */
export async function expectLively(page: Page): Promise<void> {
  const first = await snapshot(page);
  const breaths = first.dogs.map(() => ({ least: Infinity, most: -Infinity, enough: Infinity }));
  await expect.poll(async () => {
    const now = await snapshot(page);
    now.dogs.forEach((dog, i) => {
      if (!dog.drawn) return;
      const shape = Object.entries(dog.drawn.morphs).find(([name]) => /breath/i.test(name))?.[1];
      const breath = shape ?? dog.drawn.gaze.headAt.y;
      breaths[i].enough = shape === undefined ? 0.0005 : 0.05;
      breaths[i].least = Math.min(breaths[i].least, breath);
      breaths[i].most = Math.max(breaths[i].most, breath);
    });
    return now.tick > first.tick + 60 && breaths.every(({ least, most, enough }) => most - least > enough);
  }, { message: 'play goes on and every dog breathes', timeout: 60_000, intervals: [250] }).toBe(true);
}

/** Counts from the save in use. */
export async function tally(page: Page): Promise<Tally> {
  await page.waitForFunction(async () => (await window.night.tally()) !== null, undefined, { timeout: 30_000 });
  return (await page.evaluate(() => window.night.tally()))!;
}

export const total = (rows: Tally, column: number): number => rows.reduce((sum, row) => sum + row[column], 0);

/** Nothing counted before is any lower now. */
export function expectKept(now: Tally, before: Tally): void {
  const lower = before.flatMap((row, dog) => row.flatMap((count, i) =>
    (now[dog]?.[i] ?? 0) < count ? [`${COLUMNS[i]}: ${count} counted, ${now[dog]?.[i] ?? 0} kept`] : []));
  for (const line of lower) report(`lower than before: ${line}`);
  expect(lower, 'every count is kept').toEqual([]);
}

/**
 * One slow stroke from the focus-only Pet button, the way a keyboard or a switch gives it, and back to the
 * room: Pet comes closer to that dog (G20). A page that reloads in between has nothing to go back from.
 */
export async function stroke(page: Page, dog = 0): Promise<void> {
  await petButtons(page).nth(dog).focus();
  await page.evaluate(() => { window.nightStroke = true; });
  await page.keyboard.press('Enter');
  await page.getByTestId('close-up-back').press('Escape', { timeout: 5000 }).catch(async (error: unknown) => {
    if (await page.evaluate(() => window.nightStroke === true).catch(() => false)) throw error;
  });
}

async function careChoice(page: Page, choice: 'food' | 'water' | 'toy' | 'call', timeout?: number): Promise<void> {
  await page.getByTestId('care-open').tap({ timeout });
  await page.getByTestId(`care-${choice}`).tap({ timeout });
}
export const drink = (page: Page): Promise<void> => careChoice(page, 'water');
/** The same, for a moment when the page may reload between the two taps. */
export const pourSoon = (page: Page): Promise<void> => careChoice(page, 'water', 5000);
export const callOver = (page: Page): Promise<void> => careChoice(page, 'call');
export async function meal(page: Page): Promise<void> {
  await careChoice(page, 'food');
  await page.getByTestId(`food-${FOOD_IDS[0]}`).tap();
}
export async function toss(page: Page): Promise<void> {
  await careChoice(page, 'toy');
  await page.getByTestId(`toy-${TOY_IDS[0]}`).tap();
}

/**
 * Play until just before the first dog is ready for a drink, so none has had one by itself: from 0.16
 * to 0.3 at 0.03 a minute is 280 s (src/sim/wants.ts, src/sim/intents.ts, wantRates in the packs, which
 * these tests cannot import). A slower rate only means the water is poured a few times more.
 */
const BEFORE_A_DRINK_S = 278;

/** Care, the column that counts it, and the seconds of play to begin with. */
export const CARE = [
  { name: 'a stroke', column: 0, give: stroke, playFirst: 0 },
  { name: 'a meal', column: 1, give: meal, playFirst: 0 },
  { name: 'a drink', column: 2, give: drink, playFirst: BEFORE_A_DRINK_S },
  { name: 'a toss', column: 3, give: toss, playFirst: 0 },
] as const;
export const [STROKE, MEAL, DRINK] = CARE;

/** Gives care and waits until the save in this page has counted it. */
export async function careCounted(page: Page, { column, give }: (typeof CARE)[number]): Promise<Tally> {
  const before = total(await tally(page), column);
  await give(page);
  await expect.poll(async () => total(await tally(page), column), { message: 'the care is counted', timeout: 90_000 }).toBeGreaterThan(before);
  return tally(page);
}

/** Resolves once a new page has taken this one's place. */
export async function afterReload(page: Page, act: () => Promise<unknown>, timeout = 120_000): Promise<void> {
  await page.evaluate(() => { window.nightLeaving = true; });
  await act();
  await page.waitForFunction(() => !window.nightLeaving && !!window.night, undefined, { timeout });
}

/**
 * A dog is ready for a drink only after some minutes of play, and the dev tools' skip would leave
 * the real save. So the page's clock moves on here in the longest steps one frame may play: every
 * step is played and every frame drawn, only without the wait between frames. Needs
 * page.clock.install() before the home opens, and gives the page its usual clock back.
 */
export async function playOn(page: Page, seconds: number): Promise<void> {
  const until = (await snapshot(page)).simTime + seconds;
  // Well ahead of the page, whose clock runs on while this is on its way. The game plays none of the gap.
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 5000));
  while ((await snapshot(page)).simTime < until) {
    for (let i = 0; i < 50; i++) await page.clock.fastForward(83);
  }
  await page.clock.resume();
}

export { expect } from '@playwright/test';
