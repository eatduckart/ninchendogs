import { describe, expect, it } from 'vitest';
import { HEAD_TURN_RAD_S, headUnsettled } from './dogActor';
import { FACE_LEVEL_MIN_RAD } from './faceLevel';

const DEG = Math.PI / 180;

/** When a blink that falls due waits for the head (vitals stepBlink): the dog actor's reading of the face as drawn. */
describe('a blink waits for the head', () => {
  it('while the face swings, and on the frame the gaze turns to something new', () => {
    expect(headUnsettled(HEAD_TURN_RAD_S + 0.1, false, 0, true)).toBe(true);
    expect(headUnsettled(0, true, 0, true)).toBe(true);
    expect(headUnsettled(HEAD_TURN_RAD_S - 0.1, false, 0, true)).toBe(false);
  });

  it('while the face points below level where the floor under it holds, never in a clip that lowers the head on purpose', () => {
    expect(headUnsettled(0, false, FACE_LEVEL_MIN_RAD - 1 * DEG, true)).toBe(true);
    expect(headUnsettled(0, false, FACE_LEVEL_MIN_RAD + 1 * DEG, true)).toBe(false);
    expect(headUnsettled(0, false, -30 * DEG, false)).toBe(false);
  });
});
