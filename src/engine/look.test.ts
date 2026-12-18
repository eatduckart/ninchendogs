import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, describe, expect, it } from 'vitest';
import { FACE_RAISE_RAD_S } from './faceLevel';
import { createLook, LOOK_LIMITS, type Look } from './look';

const DEG = Math.PI / 180;

/**
 * The gaze on a small stand-in rig (root, body, neck, head), its face pointing level along +z at rest:
 * the same look every dog's actor builds from its own bones.
 */
describe('the look', () => {
  let engine: NullEngine | null = null;
  afterEach(() => {
    engine?.dispose();
    engine = null;
  });

  const rig = (): { look: Look; head: TransformNode; dip: (degrees: number) => void } => {
    engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    const root = new TransformNode('root', scene);
    const visual = new TransformNode('visual', scene);
    visual.parent = root;
    const neck = new TransformNode('neck', scene);
    neck.parent = visual;
    neck.position.set(0, 0.3, 0.1);
    const head = new TransformNode('head', scene);
    head.parent = neck;
    head.position.set(0, 0.06, 0.08);
    const look = createLook({ root, visual, neck, head, profile: { faceForwardModel: new Vector3(0, 0, 1), ...LOOK_LIMITS } });
    // The clip lowers (or raises) the head this many degrees for the frame, from its rest; the neck stays.
    const dip = (degrees: number): void => {
      neck.rotationQuaternion = Quaternion.Identity();
      head.rotationQuaternion = Quaternion.RotationAxis(new Vector3(1, 0, 0), degrees * DEG);
    };
    return { look, head, dip };
  };
  const pitchOf = (look: Look): number => Math.asin(Math.max(-1, Math.min(1, look.readout().face.y)));

  it('raises a head its clip holds low up to its floor, gently, even with nothing added to the clip', () => {
    // The review of the toss fixes: with no gaze offset (the offsets stay exactly zero), the look returned
    // early and left the clip's dipped head below the floor. The floor now lifts it on top of the clip
    // (faceLevel.ts, G8 round 2): no faster than FACE_RAISE_RAD_S, so the head never tosses up.
    const { look, dip } = rig();
    dip(20);
    const dipped = pitchOf(look);
    expect(dipped).toBeLessThan(-10 * DEG);
    const floor = { reducedMotion: false, snap: false, minPitch: -2 * DEG, floorWeight: 1 } as const;
    dip(20);
    look.apply(null, 0, floor);
    // No time passing: nothing raised yet, and nothing lowered.
    expect(pitchOf(look)).toBeGreaterThanOrEqual(dipped - 1e-6);
    let last = pitchOf(look);
    for (let i = 0; i < 60; i++) {
      dip(20);
      look.apply(null, 1 / 60, floor);
      const now = pitchOf(look);
      expect(now - last).toBeLessThanOrEqual(FACE_RAISE_RAD_S / 60 + 1e-6);
      last = now;
    }
    expect(last).toBeGreaterThanOrEqual(-2 * DEG - 0.5 * DEG);
  });

  it('turns no further up than its limit, or than a wider one it is given (a dog looking up at the player)', () => {
    const { look, dip } = rig();
    const high = new Vector3(0, 5, 1.5);
    for (const [limit, expected] of [[undefined, LOOK_LIMITS.maxPitchUpRadians], [24 * DEG, 24 * DEG]] as const) {
      dip(0);
      look.apply(high, 1 / 60, { reducedMotion: false, snap: true, ...(limit === undefined ? {} : { maxPitchUp: limit }) });
      for (let i = 0; i < 120; i++) {
        dip(0);
        look.apply(high, 1 / 60, { reducedMotion: false, snap: false, ...(limit === undefined ? {} : { maxPitchUp: limit }) });
      }
      expect(pitchOf(look)).toBeCloseTo(expected, 2);
    }
  });
});
