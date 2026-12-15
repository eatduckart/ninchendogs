import { describe, expect, it } from 'vitest';
import { MOOD_IDS, type MoodPose } from '../dogs/types';
import { dampChannels, moodChannels, NEUTRAL_MOOD, NO_LEAN, TAIL_FLOOR, withLean } from './moodLayer';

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

  it('settles into a petting hand: softer lids and a tilt toward the hand', () => {
    const base = moodChannels({});
    const petted = withLean(base, { amount: 1, side: 1, region: 'chin' });
    expect(petted.lidClose).toBeGreaterThan(base.lidClose);
    expect(petted.headPitch).toBeGreaterThan(0);
    expect(petted.headTilt).toBeGreaterThan(0);
    expect(withLean(base, { amount: 1, side: -1, region: 'head' }).headTilt).toBeLessThan(0);
    expect(withLean(base, NO_LEAN)).toBe(base);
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
