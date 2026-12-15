import { describe, expect, it } from 'vitest';
import { DAYPARTS, daypartAt, musicUrl } from './daypart';

/** A local time on an ordinary day; tests read local hours, so they pass in any time zone. */
const at = (hour: number, minute = 0): Date => new Date(2026, 11, 26, hour, minute);

describe('daypartAt', () => {
  it('follows local time: morning from 5, midday from 11, evening from 17', () => {
    expect(daypartAt(at(4, 59))).toBe('evening');
    expect(daypartAt(at(5, 0))).toBe('morning');
    expect(daypartAt(at(10, 59))).toBe('morning');
    expect(daypartAt(at(11, 0))).toBe('midday');
    expect(daypartAt(at(16, 59))).toBe('midday');
    expect(daypartAt(at(17, 0))).toBe('evening');
    expect(daypartAt(at(23, 59))).toBe('evening');
    expect(daypartAt(at(0, 0))).toBe('evening');
  });

  it('splits the day into three unbroken stretches', () => {
    const hours = Array.from({ length: 24 }, (_, hour) => daypartAt(at(hour)));
    const changes = hours.filter((part, hour) => part !== hours[(hour + 1) % 24]).length;
    expect(changes).toBe(3);
    expect(hours.filter((part) => part === 'morning')).toHaveLength(6);
    expect(hours.filter((part) => part === 'midday')).toHaveLength(6);
    expect(hours.filter((part) => part === 'evening')).toHaveLength(12);
  });
});

describe('musicUrl', () => {
  it('points each daypart at its Home Again track, versioned by content', () => {
    expect(DAYPARTS.map((part) => musicUrl(part, '/').split('?')[0])).toEqual([
      '/audio/music/home-again-morning.mp3',
      '/audio/music/home-again-midday.mp3',
      '/audio/music/home-again-evening.mp3',
    ]);
    for (const part of DAYPARTS) expect(musicUrl(part, '/')).toMatch(/\.mp3\?v=[0-9a-f]{12}$/);
  });

  it('keeps the deploy base path', () => {
    expect(musicUrl('midday', '/play/')).toMatch(/^\/play\/audio\/music\/home-again-midday\.mp3\?v=/);
  });
});
