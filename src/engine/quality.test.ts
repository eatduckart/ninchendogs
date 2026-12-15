import { describe, expect, it } from 'vitest';
import { hardwareScalingLevel, QUALITY_PROFILES, renderPixelRatio } from './quality';

describe('quality tiers', () => {
  it('draws low at one render pixel per CSS pixel, whatever the screen density', () => {
    expect(renderPixelRatio('low', 3)).toBe(1);
    expect(hardwareScalingLevel('low', 3)).toBe(1);
  });

  it('caps balanced at 1.5x and high at 2x the CSS pixels', () => {
    expect(renderPixelRatio('balanced', 3)).toBe(1.5);
    expect(renderPixelRatio('balanced', 1.25)).toBe(1.25);
    expect(renderPixelRatio('high', 3)).toBe(2);
    expect(hardwareScalingLevel('high', 2.625)).toBeCloseTo(0.5);
  });

  it('never renders below one pixel per CSS pixel, even for odd reports', () => {
    expect(renderPixelRatio('high', 0.5)).toBe(1);
    expect(renderPixelRatio('high', Number.NaN)).toBe(1);
  });

  it('drops the coat outline only on low', () => {
    expect(QUALITY_PROFILES.low.outline).toBe(false);
    expect(QUALITY_PROFILES.balanced.outline).toBe(true);
    expect(QUALITY_PROFILES.high.outline).toBe(true);
  });

  it('swaps the shadow map for blob shadows only on low', () => {
    expect(QUALITY_PROFILES.low.shadows).toBe('blob');
    expect(QUALITY_PROFILES.balanced.shadows).toBe('map');
    expect(QUALITY_PROFILES.high.shadows).toBe('map');
  });
});
