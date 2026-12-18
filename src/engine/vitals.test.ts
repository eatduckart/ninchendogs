import { describe, expect, it } from 'vitest';
import { blinkClosure, blinkProgress, breathValue, lidWeights, LOOK_SETTLE_S, seedFrom, startBlink, stepBlink, stepBreath, type BlinkState } from './vitals';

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

  it('gives each dog its own rhythm', () => {
    expect(startBlink(seedFrom('first')).wait).not.toBe(startBlink(seedFrom('second')).wait);
  });

  it('closes, holds and opens over a blink', () => {
    expect(blinkClosure(0)).toBe(0);
    expect(blinkClosure(0.4)).toBe(1);
    expect(blinkClosure(1)).toBe(0);
  });
});

describe('blinking while the gaze turns', () => {
  const duration = 0.3;
  const due: BlinkState = { wait: 0.01, at: -1, double: false, seed: 7, held: 0 };

  it('waits for a turn of the head to something new to settle before it blinks, never longer than LOOK_SETTLE_S', () => {
    let state = due;
    let waited = 0;
    while (blinkProgress(state, duration) === null && waited < 2) {
      state = stepBlink(state, 1 / 60, 1, duration, true);
      waited += 1 / 60;
    }
    expect(waited).toBeGreaterThan(LOOK_SETTLE_S - 2 / 60);
    expect(waited).toBeLessThanOrEqual(LOOK_SETTLE_S + 2 / 60);
  });

  it('waits through a head still swinging or dipping, up to a second, so the eyes never close on a head going down', () => {
    // The toss audit: a blink held a fixed 0.4 s after the gaze turned fired at the bottom of a head drop.
    let state = due;
    for (let t = 0; t < 0.7; t += 1 / 60) {
      state = stepBlink(state, 1 / 60, 1, duration, true);
      expect(blinkProgress(state, duration), `at ${t.toFixed(2)} s`).toBeNull();
    }
    expect(LOOK_SETTLE_S).toBeGreaterThanOrEqual(0.9);
    expect(LOOK_SETTLE_S).toBeLessThanOrEqual(1);
  });

  it('lets the quick second blink of a double go when the head starts turning', () => {
    const between: BlinkState = { wait: 0.1, at: -1, double: false, seed: 7, held: 0, follow: true };
    const turned = stepBlink(between, 1 / 60, 1, duration, true);
    // A fresh interval instead: never two blinks in a row on a head on its way somewhere.
    expect(turned.wait).toBeGreaterThan(2);
    expect(turned.follow).toBe(false);
    // Without a turn, the second blink comes as ever.
    expect(stepBlink(between, 1 / 60, 1, duration, false).wait).toBeCloseTo(0.1 - 1 / 60);
  });

  it('blinks as soon as the turn is over', () => {
    let state = stepBlink(due, 1 / 60, 1, duration, true);
    expect(blinkProgress(state, duration)).toBeNull();
    state = stepBlink(state, 1 / 60, 1, duration, false);
    expect(blinkProgress(state, duration)).not.toBeNull();
  });

  it('finishes a blink already under way, and keeps blinking every few seconds however often the gaze turns', () => {
    const blinking: BlinkState = { wait: 0, at: 0.05, double: false, seed: 7, held: 0 };
    expect(stepBlink(blinking, 1 / 60, 1, duration, true).at).toBeCloseTo(0.05 + 1 / 60);
    let state: BlinkState = startBlink(seedFrom('a dog'));
    let blinks = 0, was = false;
    for (let t = 0; t < 120; t += 1 / 60) {
      state = stepBlink(state, 1 / 60, 1, duration, true);
      const now = blinkProgress(state, duration) !== null;
      if (now && !was) blinks++;
      was = now;
    }
    expect(blinks).toBeGreaterThan(20);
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
