import { describe, expect, it } from 'vitest';
import { auditLampStudy, lampMinute, lampSequence } from './lamp-motion.mjs';

const fps = 24;
const evening = { start: 19 };
const bird = { ...evening, visitor: true };
const quiet = { hz: 120, firstVisit: null, visitSteps: 0 };
const arrival = { hz: 120, firstVisit: 183 * 120, visitSteps: 792 };
function sample(n) {
  const dogs = [0, 1].map(() => ({ blink: null, morphs: {}, eyesOpen: { seconds: 1 }, gaze: { face: { z: 1 } } }));
  const room = { daylight: [0, 0], lamps: [0.65, 0.82, 0.65, 0.82], shadows: 2, visitor: null };
  return { probe: { simTime: 181 + n / fps, dogs }, room };
}
function visit(direction = 1) {
  const frames = Array.from({ length: 12 * fps }, (_, n) => sample(n));
  for (let n = 0; n < 159; n++) {
    const x = Math.min(n - 36, 0) + Math.max(n - 122, 0);
    frames[48 + n].room.visitor = { x: direction * x / 36, y: 0.9, perched: x === 0 };
  }
  return frames;
}

describe('The lamp motion study', () => {
  it('keeps fixed hours steady and crosses each hour change only once', () => {
    expect(lampMinute(evening, 8)).toBe(19 * 60);
    for (const boundary of [5, 17, 21]) {
      const times = [0, 1, 5, 9, 14].map((s) => lampMinute({ boundary }, s));
      expect(times).toEqual([-31, -31, 0, 31, 31].map((delta) => boundary * 60 + delta));
    }
  });
  it('holds a steady evening with daylight, an unlit lamp or just one contact shadow', () => {
    const steady = Array.from({ length: 12 * fps }, (_, n) => sample(n));
    expect(() => auditLampStudy(evening, steady, fps, quiet)).not.toThrow();
    for (const change of [{ daylight: [0, 0.01] }, { lamps: [0.65, 0.82, 0, 0.82] }, { shadows: 1 }]) {
      const frame = sample(50);
      Object.assign(frame.room, change);
      expect(() => auditLampStudy(evening, steady.with(50, frame), fps, quiet)).toThrow();
    }
  });
  it('keeps the window light on the correct side of dawn and dusk', () => {
    const frames = Array.from({ length: 14 * fps }, (_, n) => sample(n));
    for (const frame of frames.slice(fps * 7)) frame.room.daylight = [0.7, 0.6];
    expect(auditLampStudy({ boundary: 5 }, frames, fps, quiet).lampsOnly).toBe(7 * fps);
    expect(() => auditLampStudy({ boundary: 17 }, frames, fps, quiet)).toThrow();
    frames[0].room.daylight = [0.7, 0.6];
    expect(() => auditLampStudy({ boundary: 5 }, frames, fps, quiet)).toThrow();
  });
  it('holds a visit that has no settled middle or no clear departure', () => {
    for (const change of [{ perched: false }, { x: 0 }]) {
      const frames = visit();
      for (const { room } of frames) if (room.visitor) Object.assign(room.visitor, change);
      expect(() => auditLampStudy(bird, frames, fps, arrival)).toThrow();
    }
  });
  it('accepts a full level visit from either side, with room before and after it', () => {
    for (const direction of [1, -1]) {
      expect(auditLampStudy(bird, visit(direction), fps, arrival)).toMatchObject({ visitFrames: 159, perchFrames: 87 });
    }
  });
  it('counts the full visit even when arrival falls between saved pictures', () => {
    const frames = visit();
    frames[206].room.visitor = null;
    const clock = { hz: 120, firstVisit: 183 * 120 - 4, visitSteps: 792 };
    expect(auditLampStudy(bird, frames, fps, clock).visitFrames).toBe(158);
    expect(() => auditLampStudy(bird, frames, fps, { ...clock, visitSteps: 791 })).toThrow();
    expect(() => auditLampStudy(bird, frames, fps, { ...clock, firstVisit: 183 * 120 })).toThrow();
  });
  it('keeps a continuous lead-in to the first visit and waits for the eyes to reopen', async () => {
    const source = visit();
    const frames = [];
    let n = -48;
    let wait = 5;
    const read = async () => {
      const frame = source[n] ?? sample(n);
      if (n === 0 || n === 288) frame.probe.dogs[1].blink = 0.2;
      n++;
      return frame;
    };
    for await (const frame of lampSequence(bird, fps, read, async () => ++wait)) frames.push(frame);
    expect(wait).toBe(147);
    expect(frames[0].probe.simTime).toBe(181 + 1 / fps);
    expect(frames.at(-1).probe.simTime).toBe(181 + 289 / fps);
    expect(auditLampStudy(bird, frames, fps, arrival).firstFrame).toBe(47);
  });
  it.each([
    (a) => { a[60].room.visitor = null; },
    (a) => { a[100].room.visitor.y += 0.1; },
    (a) => { a[152].room.visitor.x = 1; },
    (a) => { a[140].probe.dogs[1].gaze.face.z = 0; },
    (a) => { a[140].probe.dogs.pop(); },
    (a) => { a[7].probe.simTime += 0.1; },
    (a) => { a.forEach(({ probe }) => { probe.simTime -= 100; }); },
    (a) => { a[0].probe.dogs[0].blink = 0.5; },
    (a) => { a[0].probe.dogs[0].morphs = { lid: 0.5 }; },
    (a) => { a.at(-1).probe.dogs[1].blink = 0.2; },
  ])('holds an incomplete or out-of-sequence study %#', (change) => {
    const frames = visit();
    change(frames);
    expect(() => auditLampStudy(bird, frames, fps, arrival)).toThrow();
  });
});
