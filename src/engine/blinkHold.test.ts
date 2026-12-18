import { describe, expect, it } from 'vitest';
import { headUnsettled } from './dogActor';

const DEG = Math.PI / 180;

/** When a blink that falls due waits for the head (vitals stepBlink): the dog actor's reading of the face as drawn. */
describe('a blink waits for the head', () => {
  it('while the face swings, and on the frame the gaze turns to something new', () => {
    // (Fixed here, whatever the actor's own threshold: a head turning on its body at a radian a second is
    // turning; a sway of its clip at a third of a radian a second is not.)
    expect(headUnsettled(1.0, false, 0, true)).toBe(true);
    expect(headUnsettled(0, true, 0, true)).toBe(true);
    expect(headUnsettled(0.35, false, 0, true)).toBe(false);
  });

  it('while the face dips well below level where the floor under it holds, never for a trot\'s small bob, nor in a clip that lowers the head on purpose', () => {
    expect(headUnsettled(0, false, -10 * DEG, true)).toBe(true);
    expect(headUnsettled(0, false, -6 * DEG, true)).toBe(false);
    expect(headUnsettled(0, false, -2 * DEG, true)).toBe(false);
    expect(headUnsettled(0, false, -30 * DEG, false)).toBe(false);
  });
});
