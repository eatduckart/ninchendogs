import { describe, expect, it } from 'vitest';
import { FRAME_BUDGET_MS, sparklineCeiling, sparklinePoints, sparklineY } from './sparkline';

const box = { width: 100, height: 50, capacity: 5, ceiling: 40 };

describe('sparkline', () => {
  it('draws nothing until there is a sample', () => {
    expect(sparklinePoints([], box)).toBe('');
  });

  it('puts the oldest sample on the left and grows to the right', () => {
    expect(sparklinePoints([0, 20], box)).toBe('0,50 25,25');
  });

  it('keeps only the newest samples that fit', () => {
    expect(sparklinePoints([40, 0, 0, 0, 0, 20], box)).toBe('0,50 25,50 50,50 75,50 100,25');
  });

  it('pins slow frames to the top edge and odd values to the floor', () => {
    expect(sparklineY(400, box)).toBe(0);
    expect(sparklineY(-3, box)).toBe(50);
    expect(sparklineY(Number.NaN, box)).toBe(50);
  });

  it('keeps the 30 fps line on screen and grows for slower frames', () => {
    expect(sparklineCeiling([])).toBeGreaterThan(2 * FRAME_BUDGET_MS);
    expect(sparklineCeiling([5, 8])).toBeGreaterThan(2 * FRAME_BUDGET_MS);
    expect(sparklineCeiling([120])).toBeGreaterThan(120);
    expect(sparklineCeiling([Number.NaN, 10])).toBeGreaterThan(2 * FRAME_BUDGET_MS);
  });
});
