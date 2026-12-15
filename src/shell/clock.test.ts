import { describe, expect, it } from 'vitest';
import { SIM_DT } from '../sim/types';
import { MAX_FRAME_MS, MAX_STEPS_PER_FRAME, tickClock } from './clock';

describe('the fixed-step clock', () => {
  it('runs one step per sim tick of real time and carries the rest', () => {
    const tick = tickClock(0, 1000 * SIM_DT * 2.5);
    expect(tick.steps).toBe(2);
    expect(tick.carry).toBeCloseTo(SIM_DT * 0.5, 9);
    expect(tick.alpha).toBeCloseTo(0.5, 6);
  });

  it('adds up short frames until a step is due', () => {
    let carry = 0;
    let steps = 0;
    for (let i = 0; i < 120; i++) {
      const tick = tickClock(carry, 1000 / 120);
      carry = tick.carry;
      steps += tick.steps;
    }
    expect(steps).toBeGreaterThanOrEqual(59);
    expect(steps).toBeLessThanOrEqual(60);
  });

  it('never runs more than a few steps a frame and drops the backlog after time away', () => {
    for (const elapsed of [MAX_FRAME_MS, 5_000, 86_400_000 * 365 * 5]) {
      const tick = tickClock(0, elapsed);
      expect(tick.steps).toBe(MAX_STEPS_PER_FRAME);
      expect(tick.carry).toBeLessThan(SIM_DT);
      // The next ordinary frame is ordinary again: nothing was saved up.
      expect(tickClock(tick.carry, 16).steps).toBeLessThanOrEqual(2);
    }
  });

  it('ignores nonsense time and a stopped clock', () => {
    expect(tickClock(0, Number.NaN).steps).toBe(0);
    expect(tickClock(0, -500).steps).toBe(0);
    expect(tickClock(0, 100, 0).steps).toBe(0);
    expect(tickClock(0, 100, Number.NaN).steps).toBe(0);
  });

  it('lets a dev speed-up run proportionally more steps', () => {
    const normal = tickClock(0, 50);
    const fast = tickClock(0, 50, 4);
    expect(fast.steps).toBeGreaterThan(normal.steps * 3);
    expect(fast.steps).toBeLessThanOrEqual(MAX_STEPS_PER_FRAME * 4);
  });
});
