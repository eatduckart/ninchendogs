import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../config/settings';
import { DOG_SOUNDS_LEVEL, EFFECTS_LEVEL, MUSIC_LEVEL, mixFor } from './mix';

const on = { sound: true, music: true, dogSounds: true } as const;

describe('mixFor', () => {
  it('keeps the music quiet by default', () => {
    const mix = mixFor(DEFAULT_SETTINGS);
    expect(MUSIC_LEVEL).toBe(0.5);
    expect(mix.music).toBe(MUSIC_LEVEL);
    expect(mix.effects).toBe(EFFECTS_LEVEL);
    expect(mix.dogSounds).toBe(DOG_SOUNDS_LEVEL);
    expect(mix.master).toBeCloseTo(0.64, 10);
    expect(mix.master * mix.music).toBeLessThan(0.35);
  });

  it('keeps the dogs at the level they had beside the effects', () => {
    expect(DOG_SOUNDS_LEVEL).toBe(EFFECTS_LEVEL);
  });

  it('turns only the effects down when sound effects are off, and the music plays on', () => {
    const mix = mixFor({ ...DEFAULT_SETTINGS, sound: false });
    expect(mix.effects).toBe(0);
    expect(mix.master).toBeGreaterThan(0);
    expect(mix.music).toBe(MUSIC_LEVEL);
    expect(mix.dogSounds).toBe(DOG_SOUNDS_LEVEL);
  });

  it('turns only the music down when music is off', () => {
    const mix = mixFor({ ...DEFAULT_SETTINGS, music: false });
    expect(mix.music).toBe(0);
    expect(mix.master).toBeGreaterThan(0);
    expect(mix.effects).toBe(EFFECTS_LEVEL);
    expect(mix.dogSounds).toBe(DOG_SOUNDS_LEVEL);
  });

  it('turns only the dog sounds down when dog sounds are off', () => {
    const mix = mixFor({ ...DEFAULT_SETTINGS, dogSounds: false });
    expect(mix.dogSounds).toBe(0);
    expect(mix.master).toBeGreaterThan(0);
    expect(mix.music).toBe(MUSIC_LEVEL);
    expect(mix.effects).toBe(EFFECTS_LEVEL);
  });

  it('maps volume through an audio taper', () => {
    expect(mixFor({ ...on, volume: 0 }).master).toBe(0);
    expect(mixFor({ ...on, volume: 0.5 }).master).toBe(0.25);
    expect(mixFor({ ...on, volume: 1 }).master).toBe(1);
    const steps = Array.from({ length: 11 }, (_, i) => mixFor({ ...on, volume: i / 10 }).master);
    for (let i = 1; i < steps.length; i++) expect(steps[i]).toBeGreaterThan(steps[i - 1]);
  });

  it('never goes above full volume or below silence, whatever it is given', () => {
    expect(mixFor({ ...on, volume: 3 }).master).toBe(1);
    expect(mixFor({ ...on, volume: -1 }).master).toBe(0);
    expect(mixFor({ ...on, volume: Number.NaN }).master).toBe(0);
    for (const volume of [0, 0.3, 1]) {
      const mix = mixFor({ ...on, volume });
      expect(Math.max(mix.master, mix.music, mix.effects, mix.dogSounds)).toBeLessThanOrEqual(1);
    }
  });
});
