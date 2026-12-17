import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { describe, expect, it } from 'vitest';
import { HOME, perchHeightAt } from './layout';
import { blendPose, FLOOR_CLEARANCE_M, floorLift, HANDOFF_S, handoffShare, pickSupport, SUPPORT_POINTS, surfaceUnder, toyGround, yawOf } from './toyHandoff';

const pose = (x: number, y: number, z: number, yaw: number, pitch = 0, roll = 0) => ({
  pos: new Vector3(x, y, z),
  rot: Quaternion.RotationYawPitchRoll(yaw, pitch, roll),
});
const out = () => ({ pos: new Vector3(), rot: new Quaternion() });
const sameRotation = (a: Quaternion, b: Quaternion) => Math.abs(Quaternion.Dot(a, b));

describe('toy handoff easing', () => {
  it('eases from 0 to 1 over the handoff, steadily, and counts a clock that went back as done', () => {
    expect(handoffShare(0)).toBe(0);
    expect(handoffShare(HANDOFF_S)).toBe(1);
    expect(handoffShare(HANDOFF_S * 3)).toBe(1);
    expect(handoffShare(-1)).toBe(1);
    expect(handoffShare(Number.NaN)).toBe(1);
    let last = -1;
    for (let i = 0; i <= 20; i++) {
      const share = handoffShare((i / 20) * HANDOFF_S);
      expect(share).toBeGreaterThanOrEqual(last);
      last = share;
    }
  });

  it('meets both ends of the blend exactly and moves steadily between them', () => {
    const from = pose(0.1, 0.03, -0.2, 0.6);
    const to = pose(0.3, 0.05, -0.1, 2.2, 0.4, -0.1);
    const start = out(), end = out(), mid = out();
    blendPose(from, to, 0, start);
    blendPose(from, to, 1, end);
    expect(start.pos.equals(from.pos)).toBe(true);
    expect(end.pos.equals(to.pos)).toBe(true);
    expect(sameRotation(start.rot, from.rot)).toBeCloseTo(1, 9);
    expect(sameRotation(end.rot, to.rot)).toBeCloseTo(1, 9);
    // Position and rotation both move steadily toward `to`: never back, and the rotation never holds
    // still and then jumps at the end.
    let last = 0, lastRot = sameRotation(start.rot, to.rot);
    for (let i = 1; i <= 10; i++) {
      blendPose(from, to, i / 10, mid);
      const along = Vector3.Distance(from.pos, mid.pos);
      expect(along).toBeGreaterThanOrEqual(last - 1e-12);
      last = along;
      const towardTo = sameRotation(mid.rot, to.rot);
      expect(towardTo).toBeGreaterThanOrEqual(lastRot - 1e-12);
      lastRot = towardTo;
    }
    blendPose(from, to, 0.5, mid);
    expect(sameRotation(mid.rot, from.rot)).toBeLessThan(1 - 1e-6);
    expect(sameRotation(mid.rot, to.rot)).toBeLessThan(1 - 1e-6);
  });

  it('keeps the heading a toy was carried at when it is set down', () => {
    for (const yaw of [-2.5, -1, 0, 0.6, 1.4, 3]) {
      // Carried tipped up or rolled in the mouth: the floor keeps only its heading.
      expect(yawOf(Quaternion.RotationYawPitchRoll(yaw, 0.35, 0))).toBeCloseTo(yaw, 6);
      expect(yawOf(Quaternion.RotationYawPitchRoll(yaw, 0, -0.6))).toBeCloseTo(yaw, 6);
      expect(yawOf(Quaternion.RotationYawPitchRoll(yaw, 0, 0))).toBeCloseTo(yaw, 6);
    }
  });
});

describe('held toys stay above the floor', () => {
  const ballSupport = pickSupport(
    Array.from({ length: 200 }, (_, i) => {
      const a = (i / 200) * Math.PI * 2, b = ((i * 7) % 200) / 200 * Math.PI - Math.PI / 2;
      return new Vector3(Math.cos(a) * Math.cos(b) * 0.035, Math.sin(b) * 0.035, Math.sin(a) * Math.cos(b) * 0.035);
    }),
  );
  const stick = pickSupport([new Vector3(-0.1, 0, 0), new Vector3(0.1, 0, 0), new Vector3(0, 0.01, 0), new Vector3(0, -0.01, 0)]);

  it('raises a toy whose turned shape dips below the ground until it just clears it', () => {
    const tipped = Quaternion.RotationYawPitchRoll(0, 0, 0.5);
    const lift = floorLift(stick, tipped, 0.03, 0);
    expect(lift).toBeGreaterThan(0);
    let lowest = Infinity;
    for (const p of stick) lowest = Math.min(lowest, p.rotateByQuaternionToRef(tipped, new Vector3()).y);
    expect(0.03 + lift + lowest).toBeCloseTo(FLOOR_CLEARANCE_M, 9);
    // On the sofa's seat the same reasoning uses the seat's height.
    expect(floorLift(stick, tipped, 0.38, 0.35)).toBeCloseTo(lift, 9);
  });

  it('leaves a toy that is already clear where it is', () => {
    expect(floorLift(ballSupport, Quaternion.Identity(), 0.05, 0)).toBe(0);
    expect(floorLift(stick, Quaternion.RotationYawPitchRoll(1, 0, 0), 0.04, 0)).toBe(0);
    expect(floorLift([], Quaternion.Identity(), -1, 0)).toBe(0);
  });

  it('samples at most a handful of support points, always keeping the extremes', () => {
    const many = Array.from({ length: 5000 }, (_, i) => new Vector3(Math.sin(i) * 0.05, Math.cos(i * 1.3) * 0.02 - (i === 4321 ? 0.03 : 0), Math.sin(i * 0.7) * 0.04));
    const support = pickSupport(many);
    expect(support.length).toBeLessThanOrEqual(SUPPORT_POINTS);
    expect(Math.min(...support.map((p) => p.y))).toBe(Math.min(...many.map((p) => p.y)));
    expect(ballSupport.length).toBeLessThanOrEqual(SUPPORT_POINTS);
  });
});

describe('what a held or easing toy keeps clear of', () => {
  /** A ball of about 3.5 cm radius, centred on its origin. */
  const ball = pickSupport(
    Array.from({ length: 200 }, (_, i) => {
      const a = (i / 200) * Math.PI * 2, b = ((i * 7) % 200) / 200 * Math.PI - Math.PI / 2;
      return new Vector3(Math.cos(a) * Math.cos(b) * 0.035, Math.sin(b) * 0.035, Math.sin(a) * Math.cos(b) * 0.035);
    }),
  );
  /** A carried toy in the sofa's hop band, at the low-hold grip height, held by a dog on the floor in front. */
  const inBand = { x: -0.82, z: -0.5 }, holder = { x: -0.6, z: -0.5 };
  const lowHoldY = 0.037;

  it('is never lifted toward the hop curve across a perch band: the floor stays the floor there', () => {
    expect(perchHeightAt(HOME, inBand)).toBeGreaterThan(0.2);
    expect(surfaceUnder(HOME, inBand)).toBe(0);
    expect(toyGround(HOME, inBand, holder)).toBe(0);
    expect(floorLift(ball, Quaternion.Identity(), lowHoldY, toyGround(HOME, inBand, holder))).toBe(0);
    // Easing with no dog to stand on, it still reads the real surface under it.
    expect(floorLift(ball, Quaternion.Identity(), lowHoldY, toyGround(HOME, inBand, null))).toBe(0);
  });

  it('keeps clear of the seat itself, and of a dog that stands on it', () => {
    const seat = HOME.perches!.find((p) => p.spot === 'sofa')!;
    const onSeat = { x: (seat.minX + seat.maxX) / 2, z: -0.5 };
    expect(surfaceUnder(HOME, onSeat)).toBe(seat.height);
    expect(toyGround(HOME, inBand, onSeat)).toBe(seat.height);
    expect(floorLift(ball, Quaternion.Identity(), seat.height + lowHoldY, toyGround(HOME, inBand, onSeat))).toBe(0);
    // Lower than the seat under it, it rises only to just clear the seat.
    const lift = floorLift(ball, Quaternion.Identity(), seat.height, surfaceUnder(HOME, onSeat));
    expect(lift).toBeCloseTo(0.035 + FLOOR_CLEARANCE_M, 3);
  });
});
