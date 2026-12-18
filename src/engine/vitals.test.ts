import { describe, expect, it } from 'vitest';
import { blinkClosure, blinkProgress, breathValue, lidWeights, LOOK_SETTLE_S, OPEN_MOST_S, openMaxSeconds, seedFrom, startBlink, stepBlink, stepBreath, type BlinkState } from './vitals';

describe('breathing', () => {
  it('rises and falls smoothly between 0 and 1 and never stops', () => {
    let phase = 0;
    const values: number[] = [];
    for (let i = 0; i < 600; i++) {
      phase = stepBreath(phase, 1 / 60, 0.3);
      values.push(breathValue(phase));
    }
    expect(Math.min(...values)).toBeLessThan(0.02);
    expect(Math.max(...values)).toBeGreaterThan(0.98);
    for (let i = 1; i < values.length; i++) expect(Math.abs(values[i] - values[i - 1])).toBeLessThan(0.05);
  });

  it('advances only with real time and a positive rate', () => {
    expect(stepBreath(0.4, 0, 0.3)).toBe(0.4);
    expect(stepBreath(0.4, -1, 0.3)).toBe(0.4);
    expect(stepBreath(0.9, 1, 0.3)).toBeCloseTo(0.2);
  });
});

describe('blinking', () => {
  const run = (seconds: number, rate = 1, duration = 0.3): { blinks: number; closedFrames: number } => {
    let state: BlinkState = startBlink(seedFrom('a dog'));
    let blinks = 0;
    let closedFrames = 0;
    let wasBlinking = false;
    for (let t = 0; t < seconds; t += 1 / 60) {
      state = stepBlink(state, 1 / 60, rate, duration);
      const blinking = blinkProgress(state, duration) !== null;
      if (blinking && !wasBlinking) blinks++;
      if (blinking) closedFrames++;
      wasBlinking = blinking;
    }
    return { blinks, closedFrames };
  };

  it('blinks every few seconds, each blink brief', () => {
    const { blinks, closedFrames } = run(120);
    expect(blinks).toBeGreaterThan(20);
    expect(blinks).toBeLessThan(70);
    expect(closedFrames / (120 * 60)).toBeLessThan(0.15);
  });

  it('blinks less when the mood slows it and more when it quickens it', () => {
    expect(run(120, 0.5).blinks).toBeLessThan(run(120, 2).blinks);
  });

  it('never keeps the eyes open longer than OPEN_MOST_S, however slow the rate (the toss audit saw 14.2 s)', () => {
    expect(OPEN_MOST_S).toBeLessThanOrEqual(8);
    for (const rate of [0.2, 0.36, 0.6]) {
      let state: BlinkState = startBlink(seedFrom('a slow blinker'));
      let open = 0, longest = 0;
      for (let t = 0; t < 240; t += 1 / 60) {
        state = stepBlink(state, 1 / 60, rate, 0.3);
        open = blinkProgress(state, 0.3) === null ? open + 1 / 60 : 0;
        longest = Math.max(longest, open);
      }
      expect(longest, `rate ${rate}`).toBeLessThanOrEqual(8 + 2 / 60);
    }
  });

  it('gives each dog its own rhythm', () => {
    expect(startBlink(seedFrom('first')).wait).not.toBe(startBlink(seedFrom('second')).wait);
  });

  it('closes, holds and opens over a blink', () => {
    expect(blinkClosure(0)).toBe(0);
    expect(blinkClosure(0.4)).toBe(1);
    expect(blinkClosure(1)).toBe(0);
  });
});

describe('blinking while the head settles', () => {
  const duration = 0.3;
  const due: BlinkState = { wait: 0.01, at: -1, double: false, seed: 7, held: 0 };
  const DT = 1 / 60;

  /** Runs `seconds` with the head unsettled when `unsettledAt(t)`; the blinks' start times and the longest the eyes stayed open. */
  const run = (seconds: number, unsettledAt: (t: number) => boolean, rate = 1): { starts: number[]; longestOpen: number } => {
    let state: BlinkState = startBlink(seedFrom('a dog'));
    const starts: number[] = [];
    let was = false, openSince = 0, longestOpen = 0;
    for (let i = 0; i < seconds / DT; i++) {
      const t = i * DT;
      state = stepBlink(state, DT, rate, duration, unsettledAt(t));
      const now = blinkProgress(state, duration) !== null;
      if (now && !was) {
        starts.push(t);
        longestOpen = Math.max(longestOpen, t - openSince);
      }
      if (!now && was) openSince = t;
      was = now;
    }
    return { starts, longestOpen };
  };

  it('waits while the head is unsettled, and blinks as soon as it has settled', () => {
    let state = due;
    for (let t = 0; t < 0.5; t += DT) {
      state = stepBlink(state, DT, 1, duration, true);
      expect(blinkProgress(state, duration), `at ${t.toFixed(2)} s`).toBeNull();
    }
    state = stepBlink(state, DT, 1, duration, false);
    expect(blinkProgress(state, duration)).not.toBeNull();
    expect(LOOK_SETTLE_S).toBeGreaterThanOrEqual(0.9);
    expect(LOOK_SETTLE_S).toBeLessThanOrEqual(1);
  });

  it('never fires a held blink when the wait runs out with the head still unsettled: it lets it go and draws a fresh wait', () => {
    // The toss audit: a blink held a fixed time after the gaze turned fired at the bottom of a head drop.
    let state = due;
    for (let t = 0; t < LOOK_SETTLE_S + 0.2; t += DT) {
      state = stepBlink(state, DT, 1, duration, true);
      expect(blinkProgress(state, duration), `at ${t.toFixed(2)} s`).toBeNull();
    }
    expect(state.held).toBe(0);
    expect(state.wait).toBeGreaterThan(0.5);
    expect(state.double).toBe(false);
  });

  it('lets the quick second blink of a double go when a gaze turn starts', () => {
    const between: BlinkState = { wait: 0.1, at: -1, double: false, seed: 7, held: 0, follow: true };
    const turned = stepBlink(between, DT, 1, duration, true);
    // A fresh interval instead: never two blinks in a row on a head on its way somewhere.
    expect(turned.wait).toBeGreaterThan(2);
    expect(turned.follow).toBe(false);
    // Without a turn, the second blink comes as ever.
    expect(stepBlink(between, DT, 1, duration, false).wait).toBeCloseTo(0.1 - DT);
  });

  it('finishes a blink already under way', () => {
    const blinking: BlinkState = { wait: 0, at: 0.05, double: false, seed: 7, held: 0 };
    expect(stepBlink(blinking, DT, 1, duration, true).at).toBeCloseTo(0.05 + DT);
  });

  it('keeps the eyes open no longer than about 6.6 s, however long or often the head is unsettled', () => {
    expect(openMaxSeconds(1)).toBeCloseTo(6.6);
    const draw = (() => {
      let seed = 99;
      return (): number => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
    })();
    const flips: boolean[] = Array.from({ length: 1200 }, () => draw() < 0.6);
    const patterns: Record<string, (t: number) => boolean> = {
      'never settled': () => true,
      'settled half a second in every second': (t) => t % 1 < 0.5,
      'settled only briefly': (t) => t % 2 > 1.9,
      'unsettled at random': (t) => flips[Math.floor(t * 10)] ?? true,
    };
    for (const [name, unsettledAt] of Object.entries(patterns)) {
      const { starts, longestOpen } = run(120, unsettledAt);
      expect(longestOpen, name).toBeLessThanOrEqual(openMaxSeconds(1) + 2 * DT);
      expect(starts.length, name).toBeGreaterThanOrEqual(Math.floor(120 / openMaxSeconds(1)) - 1);
    }
    // At its ordinary pace, settled, the rhythm is as ever.
    expect(run(120, () => false).longestOpen).toBeLessThanOrEqual(5.6 + 2 * DT);
  });
});

describe('graded lids', () => {
  it('shows exactly one key at each named closure and cross-fades between them', () => {
    expect(lidWeights(0, 4)).toEqual([0, 0, 0, 0]);
    expect(lidWeights(0.25, 4)).toEqual([1, 0, 0, 0]);
    expect(lidWeights(0.5, 4)).toEqual([0, 1, 0, 0]);
    expect(lidWeights(1, 4)).toEqual([0, 0, 0, 1]);
    expect(lidWeights(0.375, 4)).toEqual([0.5, 0.5, 0, 0]);
    expect(lidWeights(0.125, 4)[0]).toBeCloseTo(0.5);
    expect(lidWeights(0.5, 0)).toEqual([]);
  });
});
