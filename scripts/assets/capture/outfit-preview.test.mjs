import { describe, expect, it } from 'vitest';
import { resolveOutfitPreview } from './outfit-preview.mjs';
import { bowAnchor, clothSurface } from './page/outfitPreview';

describe('wardrobe still plans', () => {
  it('keeps ordinary shots free of a preview piece', () => {
    expect(resolveOutfitPreview({})).toBeUndefined();
  });

  it.each(['everyday', 'halloween', 'christmas', 'winter'])('resolves both pieces in %s', (season) => {
    for (const piece of ['ear-bow', 'back-kerchief']) {
      const preview = resolveOutfitPreview({ still: {}, outfitPreview: { piece, season } });
      expect(preview).toMatchObject({ piece, season, colours: { cloth: expect.stringMatching(/^#[0-9A-F]{6}$/), trim: expect.stringMatching(/^#[0-9A-F]{6}$/) } });
    }
  });

  it('limits the fitting study to standing stills and known choices', () => {
    expect(() => resolveOutfitPreview({ outfitPreview: { piece: 'ear-bow', season: 'winter' } })).toThrow(/still/);
    expect(() => resolveOutfitPreview({ still: {}, posture: 'sit', outfitPreview: { piece: 'ear-bow', season: 'winter' } })).toThrow(/stand/);
    expect(() => resolveOutfitPreview({ still: {}, outfitPreview: { piece: 'knit', season: 'winter' } })).toThrow(/piece/);
    expect(() => resolveOutfitPreview({ still: {}, outfitPreview: { piece: 'ear-bow', season: 'spring' } })).toThrow(/season/);
  });
});

describe('preview fit on sampled coat', () => {
  it('finds the upper, outward ear surface and follows the measured ear pose', () => {
    const pivot = [0.10, 0.35, 0.20];
    const ear = [[0.12, 0.35, 0.22], [0.16, 0.26, 0.19], [0.14, 0.32, 0.25], [0.13, 0.35, 0.23]];
    const anchor = bowAnchor(pivot, ear, 0.5);
    expect(anchor[0]).toBeGreaterThanOrEqual(pivot[0]);
    expect(anchor[1]).toBeGreaterThan(0.30);
    expect(anchor[2]).toBeGreaterThan(0.22);
    const shift = ([x, y, z]) => [x + 0.02, y + 0.04, z];
    expect(bowAnchor(shift(pivot), ear.map(shift), 0.5)).toEqual(anchor.map((value, i) => expect.closeTo(value + [0.02, 0.04, 0][i], 5)));
  });

  it('puts the cloth above the interpolated coat, including the sides', () => {
    const coat = [[[0, 0.28, 0], [0.04, 0.25, 0], [0, 0.27, -0.04]], [[0, 0.28, 0], [-0.04, 0.25, 0], [0, 0.27, -0.04]]];
    const centre = clothSurface(coat, 0, 0, 0.012);
    const flank = clothSurface(coat, 0.04, 0, 0.012);
    expect(centre).toBeCloseTo(0.292);
    expect(flank).toBeCloseTo(0.262);
    expect(clothSurface(coat, 0.02, -0.01, 0.012)).toBeCloseTo(0.2745);
    expect(clothSurface(coat, 0.08, 0, 0.012)).toBeNull();
  });
});
