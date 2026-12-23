import { describe, expect, it } from 'vitest';
import { lampClock } from '../assets/capture/page/lamp-clock.ts';

const reading = (seconds, blink = null) => ({ eyesOpen: { seconds }, blink });
const sample = (other, visitor = false) => ({ dogs: [reading(0), other], visitor });

describe('The lamp study clock', () => {
  it('checks five evenly spaced steps for each 24 fps picture, including a long quiet wait', () => {
    const times = [];
    const clock = lampClock((seconds) => {
      times.push(seconds);
      return sample(reading(1), seconds >= 150 && seconds < 156.6);
    });
    for (let i = 0; i < 157 * 24; i++) clock.frame();
    expect(times.length).toBe(157 * 120);
    expect(times.every((t, n) => t === (n + 1) / 120)).toBe(true);
    expect(clock.report()).toMatchObject({ steps: times.length, hz: 120, firstVisit: 18000, visitSteps: 792 });
  });
  it('keeps exact open and onset readings from steps between pictures', () => {
    const clock = lampClock((seconds) => sample(seconds === 2 / 120 ? reading(8)
      : seconds === 3 / 120 ? reading(8 + 2 / 60, 0) : reading(0)));
    clock.frame();
    expect(clock.report()).toMatchObject({ steps: 5, maxOpen: 8, maxOnset: 8 + 2 / 60 });
  });
  it.each([reading(8 + 1e-10), reading(8 + 2 / 60 + 1e-10, 0), reading(NaN)])(
    'holds a reading beyond either bound even on an unsaved step %#', (outside) => {
      const clock = lampClock((seconds) => sample(seconds === 4 / 120 ? outside : reading(0)));
      expect(() => clock.frame()).toThrow();
    },
  );
  it('holds an interrupted visit between pictures', () => {
    const clock = lampClock((seconds) => sample(reading(0), seconds !== 2 / 120));
    expect(() => clock.frame()).toThrow();
  });
});
