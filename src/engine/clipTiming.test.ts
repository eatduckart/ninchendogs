import { describe, expect, it } from 'vitest';
import type { ActionBinding } from '../dogs/types';
import { advancePostureClock, clipTime, cueFor, gaitRate, GAIT_RATE, type PostureClock } from './clipTiming';

const posture: ActionBinding = {
  kind: 'posture',
  enter: { clip: 'sit_down', seconds: 0.8 },
  hold: { clip: 'sit', seconds: 4 },
  exit: { clip: 'rise_sit', seconds: 0.5 },
  tags: ['calm'],
};
const once: ActionBinding = { kind: 'once', clip: { clip: 'greet', seconds: 2 }, tags: ['social'] };
const walk: ActionBinding = { kind: 'loop', clip: { clip: 'walk', seconds: 1 }, metresPerSecond: 0.32, tags: ['active'] };
const sniff: ActionBinding = { kind: 'loop', clip: { clip: 'sniff', seconds: 3 }, tags: ['calm'] };

type Phase = 'enter' | 'hold' | 'exit' | null;
const timing = (action: 'sit' | 'greet' | 'walk', actionStartedAt: number, posturePhase: Phase) => ({ action, actionStartedAt, posturePhase });

describe('posture phase timing', () => {
  it('times the first phase of an action from actionStartedAt', () => {
    const clock = advancePostureClock(null, timing('sit', 10, 'enter'), 10.3);
    expect(clock.phaseStartedAt).toBe(10);
    const cue = cueFor(posture, clock, 10.3, 0);
    expect(cue).toMatchObject({ kind: 'seek', clip: 'sit_down', loop: false });
    expect(cue.kind === 'seek' && cue.time).toBeCloseTo(0.3);
  });

  it('holds the last frame of the enter clip if the sim lingers, never running past it', () => {
    const clock = advancePostureClock(null, timing('sit', 10, 'enter'), 12);
    const cue = cueFor(posture, clock, 12, 0);
    expect(cue.kind === 'seek' && cue.time).toBe(0.8);
  });

  it('starts the hold when the sim switches phase, so the loop begins at its first frame', () => {
    let clock: PostureClock = advancePostureClock(null, timing('sit', 10, 'enter'), 10);
    clock = advancePostureClock(clock, timing('sit', 10, 'enter'), 10.79);
    clock = advancePostureClock(clock, timing('sit', 10, 'hold'), 10.8);
    expect(clock.phaseStartedAt).toBe(10.8);
    const cue = cueFor(posture, clock, 15.3, 0);
    expect(cue).toMatchObject({ kind: 'seek', clip: 'sit', loop: true });
    expect(cue.kind === 'seek' && cue.time).toBeCloseTo(4.5);
  });

  it('times the exit from when it is first seen and holds its final frame', () => {
    let clock = advancePostureClock(null, timing('sit', 10, 'hold'), 20);
    clock = advancePostureClock(clock, timing('sit', 10, 'exit'), 30);
    expect(cueFor(posture, clock, 30.25, 0)).toMatchObject({ clip: 'rise_sit', time: 0.25, loop: false });
    expect(cueFor(posture, clock, 99, 0)).toMatchObject({ clip: 'rise_sit', time: 0.5 });
  });

  it('also works when the sim re-stamps actionStartedAt at every phase', () => {
    let clock = advancePostureClock(null, timing('sit', 10, 'enter'), 10);
    clock = advancePostureClock(clock, timing('sit', 10.8, 'hold'), 10.81);
    expect(clock.phaseStartedAt).toBe(10.8);
    clock = advancePostureClock(clock, timing('sit', 18, 'exit'), 18.02);
    expect(cueFor(posture, clock, 18.1, 0)).toMatchObject({ clip: 'rise_sit', time: expect.closeTo(0.1) });
  });

  it('keeps the clock when nothing changed', () => {
    const clock = advancePostureClock(null, timing('sit', 10, 'hold'), 11);
    expect(advancePostureClock(clock, timing('sit', 10, 'hold'), 12)).toBe(clock);
  });

  it('shows the hold when a posture arrives without a phase', () => {
    const clock = advancePostureClock(null, timing('sit', 3, null), 4);
    expect(cueFor(posture, clock, 4, 0)).toMatchObject({ clip: 'sit', loop: true });
  });

  it('never seeks before the start of a clip', () => {
    const clock = advancePostureClock(null, timing('sit', 10, 'enter'), 9.99);
    expect(cueFor(posture, clock, 9.99, 0)).toMatchObject({ time: 0 });
  });
});

describe('one-shots, loops and gaits', () => {
  it('seeks a one-shot from its start and restarts it when re-issued', () => {
    const a = advancePostureClock(null, timing('greet', 5, null), 5.5);
    const b = advancePostureClock(a, timing('greet', 9, null), 9.1);
    const first = cueFor(once, a, 5.5, 0);
    const second = cueFor(once, b, 9.1, 0);
    expect(first).toMatchObject({ clip: 'greet', time: 0.5, loop: false });
    expect(second.id).not.toBe(first.id);
    expect(cueFor(once, a, 50, 0)).toMatchObject({ time: 2 });
  });

  it('seeks plain loops from sim time and lets the sampler wrap them', () => {
    const clock = advancePostureClock(null, { action: 'sniff', actionStartedAt: 2, posturePhase: null }, 9);
    expect(cueFor(sniff, clock, 9, 0)).toMatchObject({ kind: 'seek', clip: 'sniff', time: 7, loop: true });
  });

  it('matches gait playback to speed over the measured stride', () => {
    const clock = advancePostureClock(null, timing('walk', 0, null), 1);
    expect(cueFor(walk, clock, 1, 0.32)).toMatchObject({ kind: 'gait', clip: 'walk', rate: 1 });
    expect(cueFor(walk, clock, 1, 0.48)).toMatchObject({ rate: expect.closeTo(1.5) });
    expect(gaitRate(0, 0.32)).toBe(GAIT_RATE.min);
    expect(gaitRate(10, 0.32)).toBe(GAIT_RATE.max);
    expect(cueFor(walk, clock, 1, 0.3).id).toBe(cueFor(walk, advancePostureClock(clock, timing('walk', 4, null), 4), 4, 0.3).id);
  });
});

describe('clipTime', () => {
  it('wraps loops and clamps one-shots', () => {
    expect(clipTime(5.5, 2, true)).toBeCloseTo(1.5);
    expect(clipTime(-0.5, 2, true)).toBeCloseTo(1.5);
    expect(clipTime(5.5, 2, false)).toBe(2);
    expect(clipTime(-1, 2, false)).toBe(0);
    expect(clipTime(1, 0, true)).toBe(0);
    expect(clipTime(Number.NaN, 2, true)).toBe(0);
  });
});
