/**
 * Gaze: turns a dog's neck and head toward a point with a critically damped, speed-bounded turn
 * and anatomical limits. The profile is per rig and measured from the bind pose (the face points
 * from the head bone toward the mouth), so a new dog's rig needs no hand-tuned numbers; the
 * limits are the same for every dog.
 *
 * Apply after the clip pose and mood offsets of the frame; the pose sampler rewrites neck and
 * head each frame, so nothing needs restoring.
 */
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { freshWorldMatrix } from './nodes';

export interface LookProfile {
  /** Face direction in the model's own (pre-yaw) axes; horizontal. Not a bone axis. */
  readonly faceForwardModel: Vector3;
  /** Largest total face angle from neutral, including what the clip already turned. */
  readonly maxYawRadians: number;
  readonly maxPitchUpRadians: number;
  readonly maxPitchDownRadians: number;
  /** How much of the turn the neck takes; the head takes the rest. */
  readonly neckYawShare: number;
  readonly neckPitchShare: number;
}

const DEG = Math.PI / 180;
/** The reviewed limits from the source game's gaze proof, now shared by every dog (looking up at the player, a little further up: dogActor EYE_CONTACT_UP_RAD). */
export const LOOK_LIMITS = {
  maxYawRadians: 60 * DEG,
  maxPitchUpRadians: 12 * DEG,
  maxPitchDownRadians: 16 * DEG,
  neckYawShare: 0.35,
  neckPitchShare: 0.25,
} as const;

/**
 * Face direction in the model's own axes: from the head bone toward the mouth (or jaw),
 * flattened to the ground plane. Falls back to the way the body faces.
 */
export function measureFaceForward(visual: TransformNode, head: TransformNode, snout: TransformNode | null): Vector3 {
  const toModel = Matrix.Invert(freshWorldMatrix(visual));
  if (snout) {
    const from = Vector3.TransformCoordinates(freshWorldMatrix(head).getTranslation(), toModel);
    const to = Vector3.TransformCoordinates(freshWorldMatrix(snout).getTranslation(), toModel);
    const flat = new Vector3(to.x - from.x, 0, to.z - from.z);
    if (flat.lengthSquared() > 1e-8) return flat.normalize();
  }
  const parent = visual.parent as TransformNode | null;
  const bodyForward = parent ? Vector3.TransformNormal(new Vector3(0, 0, -1), freshWorldMatrix(parent)) : new Vector3(0, 0, -1);
  const model = Vector3.TransformNormal(bodyForward, toModel);
  model.y = 0;
  return model.lengthSquared() > 1e-8 ? model.normalize() : new Vector3(0, 0, -1);
}

const clamp = (x: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, x));

/** A critically damped, speed-bounded approach. No autonomous scanning. */
function soften(value: number, velocity: number, target: number, dt: number, omega: number, maxSpeed: number): [number, number] {
  const error = value - target;
  const c = velocity + omega * error;
  const decay = Math.exp(-omega * dt);
  const next = target + (error + c * dt) * decay;
  return [
    clamp(next, value - maxSpeed * dt, value + maxSpeed * dt),
    clamp((velocity - omega * c * dt) * decay, -maxSpeed, maxSpeed),
  ];
}

export interface LookOptions {
  readonly reducedMotion: boolean;
  /** Jump straight to the aim (a dog that has just appeared). */
  readonly snap: boolean;
  /**
   * The lowest the face may point (radians above level; negative is below), or null for no floor: the
   * head is raised as needed (within the upward limit) so the face as drawn never points lower, whatever
   * the clip or the aim would do. The dog actor sets it while the face is toward the camera.
   */
  readonly minPitch?: number | null;
  /**
   * How firmly the floor holds, 0..1 (absent: 1): the head is raised to the floor by this share of the
   * way, every frame, however fast its clip dips it (the dog actor eases it in and out, so the floor
   * never snaps on or off).
   */
  readonly floorWeight?: number;
  /**
   * The most the face may point up from neutral this frame, in place of the profile's own limit (absent:
   * the profile's): the dog actor widens it a little while the dog looks at the player, so a dog sitting
   * at the player's feet can look up at them (dogActor EYE_CONTACT_UP_RAD), easing it in and out.
   */
  readonly maxPitchUp?: number;
}

export interface Look {
  apply(target: Vector3 | null, deltaSeconds: number, options: LookOptions): void;
  /** Dev tools only: the offset applied on top of the clip, where the face points and where the head is. */
  readout(): { readonly yaw: number; readonly pitch: number; readonly face: Vector3; readonly headAt: Vector3 };
}

export function createLook(parts: {
  root: TransformNode;
  visual: TransformNode;
  neck: TransformNode;
  head: TransformNode;
  profile: LookProfile;
}): Look {
  const { root, visual, neck, head, profile } = parts;
  const forward = profile.faceForwardModel.clone().normalize();
  const forwardWorld = Vector3.TransformNormal(forward, freshWorldMatrix(visual));
  const forwardInHead = Vector3.TransformNormal(forwardWorld, Matrix.Invert(freshWorldMatrix(head))).normalize();
  // Zero means an infinitely distant aim. Proximity is smoothed as well as direction so a
  // switch from a far target to a nearby face cannot snap the head.
  let inverseAimDistance = 0;
  let yaw = 0;
  let pitch = 0;
  let yawVelocity = 0;
  let pitchVelocity = 0;
  const faceWorld = (): Vector3 => Vector3.TransformNormal(forwardInHead, freshWorldMatrix(head)).normalize();

  function turn(node: TransformNode, yawAmount: number, pitchAmount: number, up: Vector3): void {
    const base = node.rotationQuaternion ?? Quaternion.FromEulerVector(node.rotation);
    const face = faceWorld();
    const yawRotation = Quaternion.RotationAxis(up, yawAmount);
    const turnedFace = face.applyRotationQuaternion(yawRotation);
    const right = Vector3.Cross(turnedFace, up).normalize();
    const delta = Quaternion.RotationAxis(right, pitchAmount).multiply(yawRotation);
    // Both directions go through the full parent inverse: decomposing a sheared world matrix
    // would mis-aim under non-uniform inherited scale.
    const parentInverse = node.parent ? Matrix.Invert(freshWorldMatrix(node.parent as TransformNode)) : Matrix.Identity();
    const currentParent = Vector3.TransformNormal(face, parentInverse).normalize();
    const desiredParent = Vector3.TransformNormal(face.applyRotationQuaternion(delta), parentInverse).normalize();
    const deltaParent = Quaternion.Identity();
    Quaternion.FromUnitVectorsToRef(currentParent, desiredParent, deltaParent);
    (node.rotationQuaternion ??= Quaternion.Identity()).copyFrom(deltaParent.multiply(base).normalize());
    freshWorldMatrix(node);
  }

  return {
    readout: () => ({ yaw, pitch, face: faceWorld(), headAt: freshWorldMatrix(head).getTranslation() }),
    apply(target, deltaSeconds, options) {
      const dt = Number.isFinite(deltaSeconds) ? clamp(deltaSeconds, 0, 0.1) : 0;
      const up = Vector3.TransformNormal(Vector3.Up(), freshWorldMatrix(root)).normalize();
      const face = faceWorld();
      const origin = freshWorldMatrix(head).getTranslation();
      const neutral = Vector3.TransformNormal(forward, freshWorldMatrix(visual)).normalize();
      const horizontal = (v: Vector3): Vector3 => v.subtract(up.scale(Vector3.Dot(v, up))).normalize();
      const yawBetween = (a: Vector3, b: Vector3): number => Math.atan2(Vector3.Dot(up, Vector3.Cross(a, b)), Vector3.Dot(a, b));
      const pitchOf = (v: Vector3): number => Math.asin(clamp(Vector3.Dot(v, up), -1, 1));
      const baseYaw = yawBetween(horizontal(neutral), horizontal(face));
      const neutralPitch = pitchOf(neutral);
      const basePitch = pitchOf(face) - neutralPitch;

      const desired = target ? target.subtract(origin) : null;
      const hasTarget = !!desired && desired.lengthSquared() > 1e-4;
      let aimYaw = 0;
      let aimPitch = 0;
      if (hasTarget && desired) {
        const inverseDistance = 1 / desired.length();
        inverseAimDistance = options.snap ? inverseDistance : inverseAimDistance + (inverseDistance - inverseAimDistance) * (1 - Math.exp(-9 * dt));
        desired.normalize();
        const flat = desired.subtract(up.scale(Vector3.Dot(desired, up)));
        aimYaw = flat.lengthSquared() > 1e-8 ? yawBetween(horizontal(neutral), flat.normalize()) : baseYaw;
        aimPitch = pitchOf(desired) - neutralPitch;
      }
      const desiredYaw = hasTarget ? clamp(aimYaw, -profile.maxYawRadians, profile.maxYawRadians) - baseYaw : 0;
      const upLimit = Number.isFinite(options.maxPitchUp) ? (options.maxPitchUp as number) : profile.maxPitchUpRadians;
      // A floor under the face (minPitch): never lower than it, raised within the upward limit.
      const floor = options.minPitch === undefined || options.minPitch === null ? null : Math.min(upLimit, options.minPitch - neutralPitch);
      const aimedPitch = hasTarget ? clamp(aimPitch, -profile.maxPitchDownRadians, upLimit) - basePitch : 0;
      const desiredPitch = floor === null ? aimedPitch : Math.max(aimedPitch, floor - basePitch);
      if (options.snap) {
        yaw = desiredYaw;
        pitch = desiredPitch;
        yawVelocity = pitchVelocity = 0;
      } else {
        // Reduced motion keeps the gaze (it is how a dog says "I see you") but turns gently.
        const omega = options.reducedMotion ? 4.5 : 9;
        const maxSpeed = options.reducedMotion ? 1 : 2;
        [yaw, yawVelocity] = soften(yaw, yawVelocity, desiredYaw, dt, omega, maxSpeed);
        [pitch, pitchVelocity] = soften(pitch, pitchVelocity, desiredPitch, dt, omega, maxSpeed);
        // Limits constrain aiming, never an authored pose: without a target the offset is free to return to zero.
        if (hasTarget) {
          yaw = clamp(yaw, -profile.maxYawRadians - baseYaw, profile.maxYawRadians - baseYaw);
          pitch = clamp(pitch, -profile.maxPitchDownRadians - basePitch, upLimit - basePitch);
        } else if (floor !== null) {
          pitch = Math.min(pitch, upLimit - basePitch);
        }
      }
      // Nothing to add to the clip's pose: done, unless a floor under the face still has to hold the head up.
      if (Math.abs(yaw) + Math.abs(pitch) < 1e-10 && floor === null) return;
      turn(neck, yaw * profile.neckYawShare, pitch * profile.neckPitchShare, up);
      // The neck moved the head's origin. Aim toward a damped virtual point from that new origin;
      // simply splitting angles would miss close faces.
      const virtualDirection = face.applyRotationQuaternion(Quaternion.RotationAxis(up, yaw));
      virtualDirection.applyRotationQuaternionToRef(Quaternion.RotationAxis(Vector3.Cross(virtualDirection, up).normalize(), pitch), virtualDirection);
      const moved = freshWorldMatrix(head).getTranslation().subtract(origin);
      const corrected = virtualDirection.subtract(moved.scale(inverseAimDistance)).normalize();
      const correctedYaw = yawBetween(horizontal(neutral), horizontal(corrected));
      const correctedPitch = pitchOf(corrected) - neutralPitch;
      const boundedYaw = hasTarget ? clamp(correctedYaw, -profile.maxYawRadians, profile.maxYawRadians) : correctedYaw;
      const aimedHead = hasTarget ? clamp(correctedPitch, -profile.maxPitchDownRadians, upLimit) : correctedPitch;
      // The floor holds the head itself, however fast the clip dips it (the smoothed aim above lags a quick dip).
      const weight = clamp(options.floorWeight ?? 1, 0, 1);
      const boundedPitch = floor === null || aimedHead >= floor ? aimedHead : aimedHead + (floor - aimedHead) * weight;
      const afterNeck = faceWorld();
      turn(head, boundedYaw - yawBetween(horizontal(neutral), horizontal(afterNeck)), boundedPitch - (pitchOf(afterNeck) - neutralPitch), up);
    },
  };
}
