import { describe, expect, it } from 'vitest';
import type { Cue } from './clipTiming';
import { BLEND_SECONDS, EMPTY_MIX, stepMix, type MixState } from './clipMixer';

const durations: Record<string, number> = { idle: 4, walk: 1, trot: 0.5, greet: 2 };
const durationOf = (clip: string): number => durations[clip] ?? 1;
const step = (simDt: number, wallDt = simDt) => ({ simDt, wallDt, durationOf });
const seek = (clip: string, time: number, loop = true, id = `${clip}@0`): Cue => ({ kind: 'seek', id, clip, time, loop });
const gait = (clip: string, rate: number): Cue => ({ kind: 'gait', id: `gait:${clip}`, clip, rate });
const total = (mix: MixState): number => mix.sources.reduce((sum, s) => sum + s.weight, 0);

describe('clip mixer', () => {
  it('shows the very first clip at full weight: never a blend from the bind pose', () => {
    const mix = stepMix(EMPTY_MIX, seek('idle', 0), step(0));
    expect(mix.sources).toHaveLength(1);
    expect(mix.sources[0]).toMatchObject({ clip: 'idle', weight: 1 });
  });

  it('cross-fades to a new clip over a quarter of a second, weights always summing to one', () => {
    let mix = stepMix(EMPTY_MIX, seek('idle', 0), step(0));
    const frames = Math.round(BLEND_SECONDS / (1 / 60));
    for (let i = 0; i < frames + 2; i++) {
      mix = stepMix(mix, seek('greet', i / 60, false, 'greet@1'), step(1 / 60));
      expect(total(mix)).toBeCloseTo(1, 9);
      if (i === 5) expect(mix.sources.find((s) => s.clip === 'idle')?.weight).toBeGreaterThan(0.5);
    }
    expect(mix.sources).toHaveLength(1);
    expect(mix.sources[0]).toMatchObject({ clip: 'greet', weight: 1 });
  });

  it('keeps fading strides moving while a held pose stays put', () => {
    let mix = stepMix(EMPTY_MIX, gait('walk', 1), step(0));
    mix = stepMix(mix, gait('walk', 1), step(0.1));
    mix = stepMix(mix, seek('greet', 0, false, 'greet@1'), step(0.05));
    const walking = mix.sources.find((s) => s.clip === 'walk');
    expect(walking?.time).toBeCloseTo(0.15);
    mix = stepMix(mix, seek('idle', 0, true, 'idle@2'), step(0.05));
    expect(mix.sources.find((s) => s.clip === 'greet')?.time).toBe(0);
  });

  it('carries the stride phase into a new gait so paws keep their footing', () => {
    let mix = stepMix(EMPTY_MIX, gait('walk', 1), step(0));
    mix = stepMix(mix, gait('walk', 1), step(0.25));
    mix = stepMix(mix, gait('trot', 1), step(0));
    expect(mix.sources.find((s) => s.clip === 'trot')?.time).toBeCloseTo(0.125);
  });

  it('integrates a continuing gait at its rate, and holds it while the sim is paused', () => {
    let mix = stepMix(EMPTY_MIX, gait('walk', 2), step(0));
    mix = stepMix(mix, gait('walk', 2), step(0.1));
    expect(mix.sources[0].time).toBeCloseTo(0.2);
    mix = stepMix(mix, gait('walk', 2), step(0, 0.5));
    expect(mix.sources[0].time).toBeCloseTo(0.2);
  });

  it('caps stacked fades to three sources and keeps the newest', () => {
    let mix = stepMix(EMPTY_MIX, seek('idle', 0), step(0));
    for (const [i, clip] of ['greet', 'walk', 'trot', 'idle'].entries()) {
      mix = stepMix(mix, seek(clip, 0, true, `${clip}#${i}`), step(1 / 60));
      expect(mix.sources.length).toBeLessThanOrEqual(3);
      expect(total(mix)).toBeCloseTo(1, 9);
      expect(mix.target).toBe(`${clip}#${i}`);
    }
  });
});
