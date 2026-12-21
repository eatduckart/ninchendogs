import { describe, expect, it } from 'vitest';
import { localDaypartAt } from './dayparts';

const at = (hour: number, minute = 0) => new Date(2026, 11, 21, hour, minute);

describe('the room and music local clock', () => {
  it('reads the four local-time bands, including night across midnight', () => {
    expect(localDaypartAt(at(0))).toBe('night');
    expect(localDaypartAt(at(4, 59))).toBe('night');
    expect(localDaypartAt(at(5))).toBe('morning');
    expect(localDaypartAt(at(11))).toBe('midday');
    expect(localDaypartAt(at(17))).toBe('evening');
    expect(localDaypartAt(at(20, 59))).toBe('evening');
    expect(localDaypartAt(at(21))).toBe('night');
  });
});
