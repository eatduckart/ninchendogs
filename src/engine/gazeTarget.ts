/**
 * Where a dog's gaze is aimed each frame (engine/look.ts turns the neck and head toward it): the
 * player (the camera), a toy where it is drawn (along the one arc the sim checked, sim/tossArc.ts),
 * a point on the floor, or where it is going. Pure maths on Babylon's vector type.
 */
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { flightPoint } from '../sim/tossArc';
import type { DogState, World } from '../sim/types';
import type { DogPose } from './interpolate';

/** A dog's eyes stand at about this share of its standing height. */
export const EYE_SHARE = 0.85;
/**
 * The most a dog lowers its gaze to look at something on or near the floor right in front of it: about
 * 7 degrees below level, so watching a toy or a spot never reads as the head dropping (the portrayal
 * red flags, 8.2 head held low). A toy in the air higher than that is looked at where it is.
 */
export const LOOK_DOWN_MAX_RAD = (7 * Math.PI) / 180;
const LOOK_DOWN_MAX = Math.tan(LOOK_DOWN_MAX_RAD);
/**
 * Further off (beyond LOOK_DOWN_FAR_M), about 2 degrees: a dog watching a spot or a toy across the
 * room, or trotting to one, carries its head up, near level. A nose-down head seen from the high
 * camera reads as heavy-lidded and low (the toss audit: the head dropping as a dog set off after a toss).
 */
export const LOOK_DOWN_FAR_RAD = (2 * Math.PI) / 180;
const LOOK_DOWN_FAR = Math.tan(LOOK_DOWN_FAR_RAD);
/** Between these distances the most a gaze lowers eases from LOOK_DOWN_MAX_RAD to LOOK_DOWN_FAR_RAD. */
export const LOOK_DOWN_NEAR_M = 0.3;
export const LOOK_DOWN_FAR_M = 0.6;
/** The middle of a toy, above where it rests (the toys stand 5 to 7 cm tall). */
export const TOY_MIDDLE_M = 0.03;

/** A point for the gaze at (x, y, z), raised so the gaze never drops more than LOOK_DOWN_MAX below level, nor LOOK_DOWN_FAR beyond LOOK_DOWN_FAR_M. */
export function gazePoint(x: number, y: number, z: number, pose: DogPose, eye: number): Vector3 {
  const reach = Math.hypot(x - pose.x, z - pose.z);
  const u = Math.min(1, Math.max(0, (reach - LOOK_DOWN_NEAR_M) / (LOOK_DOWN_FAR_M - LOOK_DOWN_NEAR_M)));
  const slope = LOOK_DOWN_MAX + (LOOK_DOWN_FAR - LOOK_DOWN_MAX) * u * u * (3 - 2 * u);
  return new Vector3(x, Math.max(y, eye - slope * reach), z);
}

/**
 * Where a dog looks this frame: the player (the camera), a toy where it is drawn (along its arc in the
 * air, tossArc.ts), a point on the floor, or where it is going.
 */
export function lookTargetFor(state: DogState, pose: DogPose, camera: Vector3, toys: World['toys'], simTime: number, eye: number): Vector3 | null {
  const at = state.lookAt;
  if (at === 'player') return camera.clone();
  if (at && 'toy' in at) {
    const toy = toys[at.toy];
    if (!toy) return null;
    if (toy.inFlight) {
      const p = flightPoint(toy.inFlight, simTime);
      return gazePoint(p.x, TOY_MIDDLE_M + p.lift, p.z, pose, eye);
    }
    return gazePoint(toy.pos.x, TOY_MIDDLE_M, toy.pos.z, pose, eye);
  }
  if (at) return gazePoint(at.x, 0.2, at.z, pose, eye);
  if (pose.speed <= 0.05) return null;
  return new Vector3(pose.x + Math.sin(pose.heading) * 1.5, 0.25, pose.z + Math.cos(pose.heading) * 1.5);
}
