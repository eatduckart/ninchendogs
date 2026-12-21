import { describe, expect, it } from 'vitest';
import { lightingTime } from './lightingTime';

const now = new Date(2026, 11, 21, 13, 30);

describe('visual time for the room', () => {
  it('honours the device preference, even in the developer view', () => {
    expect(lightingTime(true, true, '?lightHour=23', now)).toBeNull();
  });

  it('reads a fixed hour only for a developer and only within the day', () => {
    expect(lightingTime(false, true, '?lightHour=0', now)?.getHours()).toBe(0);
    expect(lightingTime(false, true, '?lightHour=23', now)?.getHours()).toBe(23);
    expect(lightingTime(false, false, '?lightHour=23', now)).toEqual(now);
    for (const value of ['', '24', '-1', '4.2', 'evening']) expect(lightingTime(false, true, `?lightHour=${value}`, now)).toEqual(now);
  });
});
