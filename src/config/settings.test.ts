import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, loadSettings, parseSettings, saveSettings, SETTINGS_KEY } from './settings';

describe('parseSettings', () => {
  it('keeps the defaults for anything missing or unreadable', () => {
    expect(parseSettings(undefined)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings({ sound: 'yes', music: 1, dogSounds: null })).toEqual(DEFAULT_SETTINGS);
  });

  it('has music and dog sounds on by default, each with its own switch', () => {
    expect(DEFAULT_SETTINGS.sound).toBe(true);
    expect(DEFAULT_SETTINGS.music).toBe(true);
    expect(DEFAULT_SETTINGS.dogSounds).toBe(true);
    const parsed = parseSettings({ sound: false, music: true, dogSounds: true });
    expect(parsed).toMatchObject({ sound: false, music: true, dogSounds: true });
  });

  it('reads settings stored before the dog sounds switch, keeping them as they were heard', () => {
    // The earlier sound switch quieted everything, music and the dogs included, so a quiet game stays quiet.
    expect(parseSettings({ sound: false, music: true, volume: 0.5 })).toMatchObject({ sound: false, music: false, dogSounds: false, volume: 0.5 });
    expect(parseSettings({ sound: true, music: false })).toMatchObject({ sound: true, music: false, dogSounds: true });
    expect(parseSettings({ sound: true, music: true })).toMatchObject({ sound: true, music: true, dogSounds: true });
  });

  it('keeps music as chosen once the switches are split, even with sound effects off', () => {
    expect(parseSettings({ sound: false, music: true, dogSounds: true })).toMatchObject({ sound: false, music: true, dogSounds: true });
    expect(parseSettings({ sound: false, music: true, dogSounds: false })).toMatchObject({ sound: false, music: true, dogSounds: false });
  });

  it('loads stored settings from their key and falls back to the defaults', () => {
    const stored = JSON.stringify({ ...DEFAULT_SETTINGS, dogSounds: false });
    expect(loadSettings({ getItem: (key) => (key === SETTINGS_KEY ? stored : null) }).dogSounds).toBe(false);
    expect(loadSettings({ getItem: () => '{not json' })).toEqual(DEFAULT_SETTINGS);
  });

  it('reads and stores the room daylight preference independently of other settings', () => {
    expect(parseSettings({}).keepDaytime).toBe(false);
    expect(parseSettings({ keepDaytime: 'yes' }).keepDaytime).toBe(false);
    const settings = parseSettings({ keepDaytime: true, music: false });
    let text = '';
    expect(saveSettings(settings, { setItem: (_key, value) => { text = value; } })).toBe(true);
    expect(loadSettings({ getItem: () => text })).toMatchObject({ keepDaytime: true, music: false });
  });
});
