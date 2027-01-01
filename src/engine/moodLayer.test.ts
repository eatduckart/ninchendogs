import { describe, expect, it } from 'vitest';
import { MOOD_IDS, type MoodPose } from '../dogs/types';
import { dampChannels, EARS_BACK, easeSeat, LID_OPEN_RATE, moodChannels, NEUTRAL_MOOD, NO_LEAN, SEATED_TAIL_RATE, seatedTail, TAIL_FLOOR, withLean } from './moodLayer';

describe('mood channels', () => {
  it('never lets a tail tuck, whatever a pack asks for', () => {
    expect(moodChannels({ tailHeight: -1 }).tailHeight).toBe(TAIL_FLOOR);
    expect(moodChannels({ tailHeight: 0.6 }).tailHeight).toBe(0.6);
  });

  it('keeps every channel in range and fills gaps with neutral values', () => {
    const wild: MoodPose = { earLift: 9, headTilt: -9, headPitch: Number.NaN, tailWag: 4, lidClose: -2, blinkRate: 0, breathRate: 99, bounce: 3 };
    expect(moodChannels(wild)).toEqual({
      earLift: 1, headTilt: -1, headPitch: -1, tailHeight: 0, tailWag: 1, lidClose: 0, blinkRate: 0.2, breathRate: 2.5, bounce: 1,
    });
    expect(moodChannels({})).toEqual(NEUTRAL_MOOD);
    expect(MOOD_IDS.length).toBeGreaterThan(0);
  });

  it('eases toward a new mood instead of snapping, independent of frame rate', () => {
    const target = moodChannels({ earLift: 1 });
    const once = dampChannels(NEUTRAL_MOOD, target, 0.2);
    let twice = dampChannels(NEUTRAL_MOOD, target, 0.1);
    twice = dampChannels(twice, target, 0.1);
    expect(once.earLift).toBeGreaterThan(0.3);
    expect(once.earLift).toBeLessThan(0.7);
    expect(twice.earLift).toBeCloseTo(once.earLift, 9);
  });

  it('lifts lowered lids within a moment, quicker than they lower, and independent of frame rate', () => {
    const sleepy = moodChannels({ lidClose: 0.5, earLift: -0.25 });
    const awake = moodChannels({ earLift: 0.4 });
    // Getting up from a sleepy rest at 60 frames a second: the lids are all but open 0.4 s on.
    let eased = sleepy;
    for (let i = 0; i < 24; i++) eased = dampChannels(eased, awake, 1 / 60);
    expect(eased.lidClose).toBeLessThanOrEqual(0.05);
    // The other channels keep their ordinary pace.
    expect(eased.earLift).toBeLessThan(0.4 - 0.1);
    // Lids lower at the ordinary pace, and lift the same at 30 or 60 frames a second.
    const lowering = dampChannels(awake, sleepy, 0.4);
    expect(lowering.lidClose).toBeGreaterThan(0.3);
    expect(lowering.lidClose).toBeLessThan(0.5);
    let at30 = sleepy;
    for (let i = 0; i < 12; i++) at30 = dampChannels(at30, awake, 1 / 30);
    expect(at30.lidClose).toBeCloseTo(eased.lidClose, 9);
    expect(LID_OPEN_RATE).toBeGreaterThan(4);
  });

  it('settles into a petting hand: softer lids and a tilt toward the hand', () => {
    const base = moodChannels({});
    const petted = withLean(base, { amount: 1, side: 1, region: 'chin' });
    expect(petted.lidClose).toBeGreaterThan(base.lidClose);
    expect(petted.headPitch).toBeGreaterThan(0);
    expect(petted.headTilt).toBeGreaterThan(0);
    expect(withLean(base, { amount: 1, side: -1, region: 'head' }).headTilt).toBeLessThan(0);
    expect(withLean(base, NO_LEAN)).toBe(base);
    // Seen from near its eyes stay as open as its mood has them, and the rest of the answer is plainer.
    for (const region of ['head', 'chin', 'back', 'belly', 'paws'] as const) {
      const lean = { amount: 1, side: 1, region }, room = withLean(base, lean), close = withLean(base, lean, 1);
      expect(close.lidClose).toBe(base.lidClose);
      expect(close.headTilt - base.headTilt).toBeGreaterThan(2 * (room.headTilt - base.headTilt));
      expect(close.earLift).toBeCloseTo(Math.max(base.earLift + 2 * (room.earLift - base.earLift), Math.min(room.earLift, EARS_BACK)), 10);
      expect({ ...close, lidClose: 0, headTilt: 0, earLift: 0 }).toEqual({ ...room, lidClose: 0, headTilt: 0, earLift: 0 });
      expect(withLean(base, lean, 0.5).lidClose).toBeCloseTo((room.lidClose + base.lidClose) / 2, 10);
    }
  });

  it('leaves a sleepy dog\'s ears room under a hand seen from near, never at the end of their range', () => {
    for (const earLift of [-0.3, -0.25, -0.2, -0.1, 0, 0.2]) for (const near of [0.25, 0.5, 1]) {
      const base = moodChannels({ earLift }), lean = { amount: 1, side: 0, region: 'head' as const };
      const room = withLean(base, lean).earLift, close = withLean(base, lean, near).earLift;
      expect(close).toBeGreaterThanOrEqual(Math.min(room, EARS_BACK));
      expect(close).toBeLessThanOrEqual(room);
    }
    expect(EARS_BACK).toBeGreaterThan(-0.85);
  });

  it('meets a touch on the back paws gently: the tail keeps wagging and nothing tenses', () => {
    const base = moodChannels({ tailWag: 0.3 });
    const paws = withLean(base, { amount: 1, side: 0, region: 'paws' });
    expect(paws.tailWag).toBeGreaterThanOrEqual(base.tailWag);
    expect(paws.tailHeight).toBe(base.tailHeight);
    expect(paws.headPitch).toBe(base.headPitch);
    expect(paws.earLift).toBeGreaterThan(-0.3);
  });
});

describe('seated tail', () => {
  const lively = moodChannels({ earLift: 0.6, headTilt: 0.2, headPitch: -0.1, tailHeight: 0.5, tailWag: 0.8, lidClose: 0.1, blinkRate: 1.2, breathRate: 1.3, bounce: 0.4 });
  const others = ['earLift', 'headTilt', 'headPitch', 'lidClose', 'blinkRate', 'breathRate', 'bounce'] as const;

  it('leaves a pack with no seated gain, or a gain of 1, exactly as it was', () => {
    for (const seat of [0, 0.5, 1]) {
      expect(seatedTail(lively, seat, undefined)).toEqual(lively);
      expect(seatedTail(lively, seat, 1)).toEqual(lively);
    }
  });

  it('softens only the added tail height and wag while seated; signs of life and expression carry on', () => {
    const seated = seatedTail(lively, 1, 0.05);
    expect(seated.tailHeight).toBeCloseTo(lively.tailHeight * 0.05, 12);
    expect(seated.tailWag).toBeCloseTo(lively.tailWag * 0.05, 12);
    for (const key of others) expect(seated[key]).toBe(lively[key]);
  });

  it('blends linearly with the seat weight, so there is no step', () => {
    const half = seatedTail(lively, 0.5, 0.05);
    expect(half.tailHeight).toBeCloseTo(lively.tailHeight * 0.525, 12);
    expect(half.tailWag).toBeCloseTo(lively.tailWag * 0.525, 12);
    expect(seatedTail(lively, 0, 0.05)).toEqual(lively);
  });

  it('treats an unreadable gain as the standing amounts and holds an out-of-range one in 0..1', () => {
    expect(seatedTail(lively, 1, Number.NaN)).toEqual(lively);
    expect(seatedTail(lively, 1, Number.POSITIVE_INFINITY)).toEqual(lively);
    expect(seatedTail(lively, 1, 3)).toEqual(lively);
    const zero = seatedTail(lively, 1, -2);
    expect(zero.tailHeight).toBe(0);
    expect(zero.tailWag).toBe(0);
    expect(seatedTail(lively, 4, 0.05).tailWag).toBeCloseTo(lively.tailWag * 0.05, 12);
  });

  it('keeps a low tail above the never-tucked floor as it softens', () => {
    const low = moodChannels({ tailHeight: -0.5 });
    for (const seat of [0, 0.25, 0.5, 1]) {
      const out = seatedTail(low, seat, 0.05).tailHeight;
      expect(out).toBeGreaterThanOrEqual(TAIL_FLOOR);
      expect(out).toBeLessThanOrEqual(0);
    }
  });

  it('settles into the sit and back out within a second, independent of frame rate', () => {
    let fast = 0;
    let slow = 0;
    for (let i = 0; i < 60; i++) fast = easeSeat(fast, true, 1 / 60);
    for (let i = 0; i < 30; i++) slow = easeSeat(slow, true, 1 / 30);
    expect(fast).toBeCloseTo(slow, 9);
    expect(fast).toBeGreaterThanOrEqual(0.95);
    let up = fast;
    for (let i = 0; i < 60; i++) up = easeSeat(up, false, 1 / 60);
    expect(up).toBeLessThanOrEqual(0.05);
  });

  it('eases rather than pops: no single frame moves more than a small step', () => {
    const limit = 1 - Math.exp(-SEATED_TAIL_RATE / 60);
    let seat = 0;
    for (let i = 0; i < 120; i++) {
      const next = easeSeat(seat, i < 60, 1 / 60);
      expect(Math.abs(next - seat)).toBeLessThanOrEqual(limit + 1e-12);
      seat = next;
    }
    expect(easeSeat(0.4, true, -1)).toBe(0.4);
  });
});
