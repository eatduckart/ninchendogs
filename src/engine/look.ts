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
import { FACE_DIP_RAD, FACE_OVER_RAD, FACE_RAISE_RAD_S, FACE_SETTLE_S } from './faceLevel';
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
/**
 * The reviewed limits from the source game's gaze proof, now shared by every dog. (While a dog looks at
 * the player, the dog actor lets its face reach a little further up: faceLevel.ts EYE_CONTACT_UP_RAD.)
 */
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
   * The lowest the face should point this frame (radians above level; negative is below), or null for
   * no floor. The head is lifted on top of its clip and its aim, within the upward limit, so the face's
   * slow level never sits lower: a pose the clip holds low (longer than about FACE_SETTLE_S) is raised to
   * it, while the clip's quicker motion (a gait's nod, a gesture) still shows around it (at most
   * FACE_DIP_RAD below, FACE_OVER_RAD above); an aim lower than the floor is lifted too. The lift
   * raises the face no faster than FACE_RAISE_RAD_S (faceLevel.ts). The dog actor sets it in clips that
   * carry the head up.
   */
  readonly minPitch?: number | null;
  /**
   * How much of that lift applies, 0..1 (absent: 1). The dog actor eases it in and out as clips change,
   * so the head is never dropped or raised at once.
   */
  readonly floorWeight?: number;
  /** Let the slow level follow changes of aim while leaving the gait's own nod free (a dog walking with its eyes on a toy, in the wider room). */
  readonly separateAim?: boolean;
  /**
   * The most the face may point up from neutral this frame, in place of the profile's own limit (absent:
   * the profile's). The dog actor widens it while the dog looks at the player (faceLevel.ts EYE_CONTACT_UP_RAD).
   */
  readonly maxPitchUp?: number;
}

export interface Look {
  apply(target: Vector3 | null, deltaSeconds: number, options: LookOptions): void;
  /**
   * Where the face points now (a unit vector, world) and where the head bone is: as last posed; and, for
   * dev tools, the gaze offset on top of the clip (yaw, pitch) and the floor's lift on top of that (radians).
   */
  readout(): { readonly face: Vector3; readonly headAt: Vector3; readonly yaw: number; readonly pitch: number; readonly lift: number };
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
  // The head's slow level as its clip and aim would draw it (pitch from neutral, followed over
  // FACE_SETTLE_S), and the lift the floor adds on top (radians).
  let headLevel: number | null = null;
  let lift = 0;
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
    readout: () => ({ face: faceWorld(), headAt: freshWorldMatrix(head).getTranslation(), yaw, pitch, lift }),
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
      const upLimit = options.maxPitchUp !== undefined && Number.isFinite(options.maxPitchUp) ? options.maxPitchUp : profile.maxPitchUpRadians;
      // The floor under the face (minPitch, from neutral here), within the upward limit.
      const floor = options.minPitch === undefined || options.minPitch === null || !Number.isFinite(options.minPitch)
        ? null
        : Math.min(upLimit, options.minPitch - neutralPitch);
      const desiredYaw = hasTarget ? clamp(aimYaw, -profile.maxYawRadians, profile.maxYawRadians) - baseYaw : 0;
      const desiredPitch = hasTarget ? clamp(aimPitch, -profile.maxPitchDownRadians, upLimit) - basePitch : 0;
      const previousPitch = pitch;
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
        }
      }
      // The head's slow level follows it over FACE_SETTLE_S, never further below it than FACE_OVER_RAD
      // (coming up, it is not left behind) nor above it than FACE_DIP_RAD (a dip is taken up in time).
      const follow = (natural: number): number => {
        const next = options.snap || headLevel === null ? natural : headLevel + (natural - headLevel) * (1 - Math.exp(-dt / FACE_SETTLE_S));
        return (headLevel = clamp(next, natural - FACE_OVER_RAD, natural + FACE_DIP_RAD));
      };
      // Nothing to add to the clip's pose: done.
      if (Math.abs(yaw) + Math.abs(pitch) < 1e-10 && floor === null) {
        follow(basePitch);
        lift = 0;
        return;
      }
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
      // The floor's lift: what raises the head's slow level to the floor, so the clip's quicker motion
      // shows around it (at most FACE_DIP_RAD below, FACE_OVER_RAD above). It gives way at once as the
      // clip or the aim comes up by itself (so it never carries the face past that), and grows no faster
      // than FACE_RAISE_RAD_S.
      // While a dog walks with its eyes on a toy, mostly one in the air, the aim rises and comes down with it.
      // Move the previous level with this step's gaze so only the clip's motion lags behind.
      // Using the change in pitch keeps the same level on entry and exit without a reset. That change also
      // evens out the clip's nod. Over ten sessions the head nodded about as much with this as without.
      // For a dog fetching a toss it ends as the toy lands. From then on it looks at a spot on the floor, as in the
      // usual room. (Setting off for a toy that lies there, a dog looks at it for up to a second. That counts too.)
      // Carried on from there, it held the face 2 to 6 degrees higher, off the toy (2026-12-31).
      if (options.separateAim && hasTarget && headLevel !== null) headLevel += pitch - previousPitch;
      const level = follow(aimedHead);
      const weight = floor === null ? 0 : clamp(options.floorWeight ?? 1, 0, 1);
      const wanted = floor === null ? 0 : weight * Math.max(0, clamp(floor - level, floor - FACE_DIP_RAD - aimedHead, floor + FACE_OVER_RAD - aimedHead));
      lift = options.snap || wanted <= lift ? wanted : Math.min(wanted, lift + FACE_RAISE_RAD_S * dt);
      const boundedPitch = aimedHead + lift;
      const afterNeck = faceWorld();
      turn(head, boundedYaw - yawBetween(horizontal(neutral), horizontal(afterNeck)), boundedPitch - (pitchOf(afterNeck) - neutralPitch), up);
    },
  };
}
