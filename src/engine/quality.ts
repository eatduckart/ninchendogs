/**
 * What each quality tier costs. Pure data and arithmetic so the tiers can be tested and tuned
 * without a GPU. Low draws one render pixel per CSS pixel, swaps the shadow map for soft blob
 * shadows and drops the coat outline (each outlined coat is drawn three times a frame), as the
 * plan's low tier asks; balanced and high allow more pixels on dense screens.
 */
import type { Quality } from './types';

export interface QualityProfile {
  /** Most render pixels per CSS pixel this tier allows. */
  readonly maxPixelRatio: number;
  /** One 1024 shadow map from the sun, or a soft disc under each dog. */
  readonly shadows: 'map' | 'blob';
  /** Percentage-closer filtering quality for the shadow map (unused for blob shadows). */
  readonly shadowFilter: 'low' | 'medium';
  /** The warm outline around each dog's coat. */
  readonly outline: boolean;
}

export const QUALITY_PROFILES: Readonly<Record<Quality, QualityProfile>> = {
  low: { maxPixelRatio: 1, shadows: 'blob', shadowFilter: 'low', outline: false },
  balanced: { maxPixelRatio: 1.5, shadows: 'map', shadowFilter: 'low', outline: true },
  high: { maxPixelRatio: 2, shadows: 'map', shadowFilter: 'medium', outline: true },
};

export const SHADOW_MAP_SIZE = 1024;

/** Render pixels per CSS pixel: the device ratio, capped by the tier, never below 1. */
export function renderPixelRatio(quality: Quality, devicePixelRatio: number): number {
  const dpr = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  return Math.max(1, Math.min(dpr, QUALITY_PROFILES[quality].maxPixelRatio));
}

/** Babylon's hardware scaling level is the inverse: CSS pixels per render pixel. */
export function hardwareScalingLevel(quality: Quality, devicePixelRatio: number): number {
  return 1 / renderPixelRatio(quality, devicePixelRatio);
}
