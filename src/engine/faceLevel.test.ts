import { describe, expect, it } from 'vitest';
import {
  cameraUpFrom, EYE_CONTACT_BELOW_RAD, EYE_CONTACT_UP_RAD, eyeContactReach, FACE_BELOW_CAMERA_MAX_RAD, FACE_LEVEL_MIN_RAD, FACE_LEVEL_WHILE_LOOKING, FACE_UP_ACTIONS,
  faceFloor,
} from './faceLevel';

const DEG = Math.PI / 180;
/** A camera `up` degrees above level, seen from a head at the origin, out along +z. */
const cameraAt = (up: number, distance = 5): { x: number; y: number; z: number } =>
  ({ x: 0, y: Math.sin(up * DEG) * distance, z: Math.cos(up * DEG) * distance });
const head = { x: 0, y: 0, z: 0 };

describe('the floor under a dog face', () => {
  it('keeps a face just under level when there is no camera, or the camera stands low', () => {
    expect(faceFloor(head, { x: 0, y: 0, z: 1 }, null)).toBeCloseTo(FACE_LEVEL_MIN_RAD);
    expect(faceFloor(head, { x: 0, y: 0, z: 1 }, cameraAt(10))).toBeCloseTo(FACE_LEVEL_MIN_RAD);
  });

  it('holds a face turned toward a high camera no more than the set angle below the line to it', () => {
    for (const up of [25, 36, 44]) {
      expect(faceFloor(head, { x: 0, y: 0, z: 1 }, cameraAt(up))).toBeCloseTo(up * DEG - FACE_BELOW_CAMERA_MAX_RAD);
      // Turned 50 degrees across the floor: still toward the camera.
      expect(faceFloor(head, { x: Math.sin(50 * DEG), y: 0, z: Math.cos(50 * DEG) }, cameraAt(up))).toBeCloseTo(up * DEG - FACE_BELOW_CAMERA_MAX_RAD);
    }
  });

  it('eases off as the face turns away, to just under level once its eyes are out of view', () => {
    const at = (across: number): number => faceFloor(head, { x: Math.sin(across * DEG), y: 0, z: Math.cos(across * DEG) }, cameraAt(40));
    expect(at(80)).toBeLessThan(at(60));
    expect(at(80)).toBeGreaterThan(at(100));
    expect(at(100)).toBeCloseTo(FACE_LEVEL_MIN_RAD);
    expect(at(180)).toBeCloseTo(FACE_LEVEL_MIN_RAD);
  });

  it('meets the player with a gentle look up, within its widest reach', () => {
    const ordinary = 12 * DEG;
    expect(eyeContactReach(15 * DEG, ordinary)).toBeCloseTo(ordinary);
    expect(eyeContactReach(27 * DEG, ordinary)).toBeCloseTo(27 * DEG - EYE_CONTACT_BELOW_RAD);
    expect(eyeContactReach(44 * DEG, ordinary)).toBeCloseTo(EYE_CONTACT_UP_RAD);
    expect(cameraUpFrom(head, cameraAt(30))).toBeCloseTo(30 * DEG);
    expect(cameraUpFrom(head, null)).toBeNull();
  });

  it('leaves the clips that lower the head on purpose to their own motion', () => {
    for (const action of ['sniff', 'eat', 'drink', 'chew', 'pickup', 'drop', 'lie', 'nap', 'petted', 'stretch'] as const) {
      expect(FACE_UP_ACTIONS.has(action)).toBe(false);
    }
    for (const action of ['idle', 'walk', 'trot', 'sit'] as const) expect(FACE_UP_ACTIONS.has(action)).toBe(true);
  });

  it('lets a dog lying down lift its head to look at something, and no other resting clip', () => {
    expect([...FACE_LEVEL_WHILE_LOOKING]).toEqual(['lie']);
    for (const action of FACE_LEVEL_WHILE_LOOKING) expect(FACE_UP_ACTIONS.has(action)).toBe(false);
  });
});
