import { describe, expect, it } from 'vitest';
import { DAYLIGHT_PRESETS, daylightWeightsAt, easeDaylight, mixLighting } from './daylight';

const at = (hour: number, minute = 0) => new Date(2026, 11, 21, hour, minute);

describe('daylight profiles', () => {
  it('keeps the usual scene when daytime is requested', () => {
    expect(daylightWeightsAt(null)).toEqual([0, 1, 0, 0]);
    expect(mixLighting(daylightWeightsAt(null))).toEqual(mixLighting(daylightWeightsAt(at(13))));
    expect(DAYLIGHT_PRESETS.midday).toMatchObject({ fillIntensity: 0.74, keyIntensity: 0.6, sunbeam: 1, lamplight: 0 });
  });

  it('makes the evening and night light come from the side and keeps a warm floor patch', () => {
    for (const hour of [19, 23]) {
      const light = mixLighting(daylightWeightsAt(at(hour)));
      expect(light.keyDirection[1]).toBeGreaterThan(-0.55);
      expect(light.lamplight).toBeGreaterThan(0);
      expect(light.fillIntensity).toBeGreaterThanOrEqual(0.6);
      expect(light.keyIntensity).toBeGreaterThanOrEqual(0.35);
    }
    expect(mixLighting(daylightWeightsAt(at(23))).sunbeam).toBe(0);
  });

  it('blends between times continuously and eases a clock or preference change', () => {
    const before = daylightWeightsAt(at(20, 59));
    const after = daylightWeightsAt(at(21, 1));
    expect(before.reduce((sum, value) => sum + value, 0)).toBeCloseTo(1);
    expect(after[3] - before[3]).toBeLessThan(0.1);
    expect(after[3]).toBeGreaterThan(before[3]);
    const noon = daylightWeightsAt(at(13));
    const night = daylightWeightsAt(at(23));
    expect(easeDaylight(noon, night, 0)).toEqual(noon);
    const next = easeDaylight(noon, night, 0.1);
    expect(next[3]).toBeGreaterThan(0);
    expect(next[3]).toBeLessThan(0.1);
    expect(easeDaylight(noon, night, 30)).toEqual(night);
  });
});
