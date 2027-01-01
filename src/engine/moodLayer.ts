/**
 * Mood made visible: a pack's MoodPose (ears, head, tail, lids) layered over whatever clip
 * plays, plus a small lean into a petting hand. The same amplitudes apply to every dog; a rig
 * that lacks a bone simply shows less. While a dog sits, a pack may soften the added tail height
 * and wag. Pure channel maths first, then the bone rig.
 *
 * Axes are measured once, in the bind pose, as the dog's own lateral / up / forward directions
 * expressed in each bone's local frame, so the layer needs no per-rig tables. Offsets are applied
 * after the pose sampler has rewritten the clip pose, so they never accumulate.
 */
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { MoodPose } from '../dogs/types';
import type { PetRegion } from '../sim/types';
import { freshWorldMatrix } from './nodes';

export interface MoodChannels {
  readonly earLift: number;
  readonly headTilt: number;
  readonly headPitch: number;
  readonly tailHeight: number;
  readonly tailWag: number;
  readonly lidClose: number;
  readonly blinkRate: number;
  readonly breathRate: number;
  /** 0 still .. 1 a small springy bob of the body. */
  readonly bounce: number;
}

export const NEUTRAL_MOOD: MoodChannels = {
  earLift: 0, headTilt: 0, headPitch: 0, tailHeight: 0, tailWag: 0, lidClose: 0, blinkRate: 1, breathRate: 1, bounce: 0,
};

/** Guardrail: a tail is never tucked, whatever a pack asks for. */
export const TAIL_FLOOR = -0.5;

const clamp = (x: number, lo: number, hi: number): number => (Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : lo);

export function moodChannels(pose: MoodPose): MoodChannels {
  return {
    earLift: clamp(pose.earLift ?? 0, -1, 1),
    headTilt: clamp(pose.headTilt ?? 0, -1, 1),
    headPitch: clamp(pose.headPitch ?? 0, -1, 1),
    tailHeight: clamp(pose.tailHeight ?? 0, TAIL_FLOOR, 1),
    tailWag: clamp(pose.tailWag ?? 0, 0, 1),
    lidClose: clamp(pose.lidClose ?? 0, 0, 1),
    blinkRate: clamp(pose.blinkRate ?? 1, 0.2, 3),
    breathRate: clamp(pose.breathRate ?? 1, 0.4, 2.5),
    bounce: clamp(pose.bounce ?? 0, 0, 1),
  };
}

/**
 * How quickly lowered lids lift again, per second: a dog getting up from a sleepy rest has its eyes open
 * within a moment (closed by half, they are under a tenth closed in a quarter second and all but open in
 * 0.4 s), never carrying heavy lids into what it does next. Lids lower at the ordinary pace.
 */
export const LID_OPEN_RATE = 10;

/** Eases every channel toward its target; `rate` per second, frame-rate independent. Lids lift at LID_OPEN_RATE. */
export function dampChannels(current: MoodChannels, target: MoodChannels, dt: number, rate = 4): MoodChannels {
  const step = Math.max(0, dt);
  const k = 1 - Math.exp(-rate * step);
  const out = {} as Record<keyof MoodChannels, number>;
  for (const key of Object.keys(target) as (keyof MoodChannels)[]) {
    const kk = key === 'lidClose' && target[key] < current[key] ? 1 - Math.exp(-Math.max(rate, LID_OPEN_RATE) * step) : k;
    out[key] = current[key] + (target[key] - current[key]) * kk;
  }
  return out;
}

/** How quickly the seated tail softening settles, per second (a little slower than the mood ease). */
export const SEATED_TAIL_RATE = 3;

/** Eases a 0..1 seat weight toward 1 while the dog sits and 0 once it stands; frame-rate independent. */
export function easeSeat(current: number, seated: boolean, dt: number, rate = SEATED_TAIL_RATE): number {
  return current + ((seated ? 1 : 0) - current) * (1 - Math.exp(-rate * Math.max(0, dt)));
}

/**
 * Softens the added tail height and wag by a pack's seated gain as the seat weight rises. Every
 * other channel passes through as is. An absent or non-finite gain keeps the standing amounts.
 */
export function seatedTail(c: MoodChannels, seat: number, gain: number | undefined): MoodChannels {
  const g = gain === undefined || !Number.isFinite(gain) ? 1 : clamp(gain, 0, 1);
  const s = clamp(seat, 0, 1);
  const k = 1 - s * (1 - g);
  return k === 1 ? c : { ...c, tailHeight: c.tailHeight * k, tailWag: c.tailWag * k };
}

/** How a dog settles into a petting hand, per region: softer lids, relaxed ears, a lean. */
const PET_RESPONSE: Readonly<Record<PetRegion, Partial<Record<keyof MoodChannels, number>>>> = {
  head: { earLift: -0.35, headPitch: 0.25, lidClose: 0.3 },
  chin: { headPitch: 0.5, lidClose: 0.35 },
  back: { tailWag: 0.3, lidClose: 0.2 },
  belly: { tailWag: 0.2, lidClose: 0.3 },
  // A light touch on the back paws: ears ease back a touch and the tail keeps a small wag.
  paws: { earLift: -0.1, tailWag: 0.1 },
};

export interface Lean {
  /** 0..1, eased in when a stroke starts and out when it ends. */
  readonly amount: number;
  /** -1 hand on the dog's left .. 1 on its right. */
  readonly side: number;
  readonly region: PetRegion | null;
}

export const NO_LEAN: Lean = { amount: 0, side: 0, region: null };

/** From near a hand eases the ears back this far at most (about 16 degrees), so that a sleepy dog's hang softly too. */
export const EARS_BACK = -0.8;

/**
 * `near` 0..1: how far the camera has come close to this dog (G20). Lids a third down read as settling in
 * from across the room and as tired from near, so there its eyes stay open and it blinks as ever. The
 * rest of the answer is made plainer instead: the ears ease back twice as far and the head tips about
 * twice as far toward the hand.
 */
export function withLean(base: MoodChannels, lean: Lean, near = 0): MoodChannels {
  if (lean.amount <= 0 || !lean.region) return base;
  const response = PET_RESPONSE[lean.region];
  const out = { ...base } as Record<keyof MoodChannels, number>;
  for (const key of Object.keys(response) as (keyof MoodChannels)[]) out[key] += (response[key] ?? 0) * lean.amount * (key === 'lidClose' ? 1 - near : 1);
  const further = (response.earLift ?? 0) * lean.amount * near;
  out.earLift = Math.max(out.earLift + further, Math.min(out.earLift, EARS_BACK));
  out.headTilt += lean.side * (0.4 + 0.5 * near) * lean.amount;
  return moodChannels(out);
}

/** Radians at full channel strength, shared by every dog. */
export const MOOD_RANGE = {
  ear: 0.35,
  headTilt: 0.28,
  headPitch: 0.22,
  neckShare: 0.4,
  tailHeight: 0.4,
  wag: 0.45,
  wagHz: 3.2,
  /** Height of a full bounce, as a share of the dog's height, and its rate. */
  bounce: 0.025,
  bounceHz: 1.6,
} as const;

export interface MoodBones {
  readonly earL?: TransformNode;
  readonly earR?: TransformNode;
  readonly neck?: TransformNode;
  readonly head?: TransformNode;
  readonly tail: readonly TransformNode[];
}

interface BoneAxes {
  readonly node: TransformNode;
  readonly lateral: Vector3;
  readonly up: Vector3;
  readonly forward: Vector3;
  /** Which way round the lateral axis lifts this bone (ears: tip forward; tail: tip up). */
  readonly lift: number;
}

export interface MoodRig {
  /** `wagPhase` in radians, advanced by the caller on real time. */
  apply(channels: MoodChannels, wagPhase: number, reducedMotion: boolean): void;
}

/**
 * Measures the bones in the current (bind) pose. `frame` is the node whose local axes are the
 * dog's own: +X its left-to-right, +Y up, -Z the way it faces.
 */
export function createMoodRig(frame: TransformNode, bones: MoodBones): MoodRig {
  const frameWorld = freshWorldMatrix(frame).clone();
  const frameInverse = Matrix.Invert(frameWorld);
  const measure = (node: TransformNode, liftToward: Vector3): BoneAxes => {
    const world = freshWorldMatrix(node);
    const toLocal = frameWorld.multiply(Matrix.Invert(world));
    const axis = (v: Vector3): Vector3 => Vector3.TransformNormal(v, toLocal).normalize();
    // The bone points along its local +Y (the glTF convention every pack's rig uses).
    const pointing = Vector3.TransformNormal(Vector3.TransformNormal(Vector3.Up(), world), frameInverse).normalize();
    const swing = Vector3.Cross(new Vector3(1, 0, 0), pointing);
    return {
      node,
      lateral: axis(new Vector3(1, 0, 0)),
      up: axis(new Vector3(0, 1, 0)),
      forward: axis(new Vector3(0, 0, -1)),
      lift: Vector3.Dot(swing, liftToward) < 0 ? -1 : 1,
    };
  };
  const forwardDir = new Vector3(0, 0, -1);
  const ears = [bones.earL, bones.earR].filter((n): n is TransformNode => !!n).map((n) => measure(n, forwardDir));
  const neck = bones.neck ? measure(bones.neck, forwardDir) : null;
  const head = bones.head ? measure(bones.head, forwardDir) : null;
  const tail = bones.tail.map((n) => measure(n, Vector3.Up()));
  const heightShare = tail.map((_, i) => (tail.length - i) / ((tail.length * (tail.length + 1)) / 2));

  const offset = new Quaternion();
  const turn = new Quaternion();
  const rotate = (bone: BoneAxes, ...turns: readonly [Vector3, number][]): void => {
    offset.set(0, 0, 0, 1);
    for (const [axis, angle] of turns) {
      if (Math.abs(angle) < 1e-6) continue;
      Quaternion.RotationAxisToRef(axis, angle, turn);
      offset.multiplyInPlace(turn);
    }
    const rotation = bone.node.rotationQuaternion;
    if (!rotation) return;
    rotation.multiplyInPlace(offset).normalize();
  };

  return {
    apply(c, wagPhase, reducedMotion) {
      for (const ear of ears) rotate(ear, [ear.lateral, c.earLift * MOOD_RANGE.ear * ear.lift]);
      const pitch = c.headPitch * MOOD_RANGE.headPitch;
      if (neck) rotate(neck, [neck.lateral, pitch * MOOD_RANGE.neckShare]);
      if (head) rotate(head, [head.lateral, pitch * (1 - MOOD_RANGE.neckShare)], [head.forward, c.headTilt * MOOD_RANGE.headTilt]);
      const wag = c.tailWag * MOOD_RANGE.wag * (reducedMotion ? 0.4 : 1);
      tail.forEach((bone, i) => {
        const height = c.tailHeight * MOOD_RANGE.tailHeight * heightShare[i] * bone.lift;
        const sway = (wag / tail.length) * Math.sin(wagPhase - 0.7 * i);
        rotate(bone, [bone.lateral, height], [bone.up, sway]);
      });
    },
  };
}
