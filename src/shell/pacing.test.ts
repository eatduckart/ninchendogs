import { describe, expect, it } from 'vitest';
import { DRAW_INTERVAL_MS, FRESH_PACE, pace, SLOW_FOR_MS, type PaceState } from './pacing';

/** Animation frames every `everyMs` for `seconds`; returns how many drew and the final state. */
function run(everyMs: number, seconds: number, start: PaceState = FRESH_PACE, from = 0): { draws: number; state: PaceState; end: number } {
  let state = start;
  let draws = 0;
  let now = from;
  for (; now < from + seconds * 1000; now += everyMs) {
    const step = pace(state, now);
    state = step.state;
    if (step.draw) draws++;
  }
  return { draws, state, end: now };
}

describe('draw pacing', () => {
  it('draws about 60 times a second on a 120 Hz display', () => {
    const { draws, state } = run(1000 / 120, 10);
    expect(draws).toBeGreaterThanOrEqual(595);
    expect(draws).toBeLessThanOrEqual(605);
    expect(state.cadence).toBe('full');
  });

  it('draws every frame on a 60 Hz display', () => {
    expect(run(1000 / 60, 10).draws).toBeGreaterThanOrEqual(599);
  });

  it('keeps close to 60 a second on a 90 Hz display', () => {
    const { draws } = run(1000 / 90, 10);
    expect(draws).toBeGreaterThan(560);
    expect(draws).toBeLessThanOrEqual(605);
  });

  it('eases to 30 a second when frames stay slow, and stays eased', () => {
    const slow = run(25, (SLOW_FOR_MS + 1000) / 1000);
    expect(slow.state.cadence).toBe('eased');
    const after = run(1000 / 120, 10, slow.state, slow.end);
    expect(after.draws).toBeGreaterThanOrEqual(295);
    expect(after.draws).toBeLessThanOrEqual(305);
  });

  it('does not ease for a short slow patch', () => {
    const patch = run(25, 1);
    const recovered = run(1000 / 60, 10, patch.state, patch.end);
    expect(recovered.state.cadence).toBe('full');
  });

  it('treats a long gap as a pause, not as a slow frame', () => {
    let state = run(1000 / 60, 1).state;
    for (let i = 0; i < 10; i++) state = pace(state, 2000 + i * 5000).state;
    expect(state.cadence).toBe('full');
    expect(state.averageMs).toBeLessThan(DRAW_INTERVAL_MS.full + 1);
  });
});
