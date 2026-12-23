/**
 * Where a dog's gaze is aimed each frame (engine/look.ts turns the neck and head toward it): the
 * player (the camera), a toy where it is drawn (along the one arc the sim checked, sim/tossArc.ts),
 * a point on the floor, or where it is going. Pure maths on Babylon's vector type. Each target is where
 * the thing is: the face itself is kept up where it can be seen by the dog actor (faceLevel.ts, decided
 * at G8 round 2), so a look down at the floor never carries the head low.
 */
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { HOME, perchHeightAt, type HomeLayout } from '../scenes/home/layout';
import { flightPoint } from '../sim/tossArc';
import type { DogState, World } from '../sim/types';
import type { DogPose } from './interpolate';

/** A dog's eyes stand at about this share of its standing height. */
export const EYE_SHARE = 0.85;
/** The middle of a toy, above where it rests (the toys stand 5 to 7 cm tall). */
export const TOY_MIDDLE_M = 0.03;
/** A look at a point on the floor aims this high above it. */
const FLOOR_LOOK_M = 0.2;
/** Aim a little above the toy's resting surface, capped at eye level unless the toy itself is higher. */
export const lyingToyLook = (eyeAboveSurface: number | null): number =>
  Math.max(TOY_MIDDLE_M, Math.min(FLOOR_LOOK_M, eyeAboveSurface ?? FLOOR_LOOK_M));

/** How far ahead a dog on its way somewhere looks. */
const LOOK_AHEAD_M = 1.5;
/**
 * On its way (moving, or rising from a sit), a dog looks at the player only while they are within this
 * angle of where it is heading; further round, it looks where it is going. The frame audits found a dog
 * turning from the viewer to fetch a toy with its head still turned back to the camera over its shoulder,
 * which reads as looking back before leaving (the portrayal checklist, 8.4).
 */
const PLAYER_ON_THE_WAY_RAD = Math.PI / 3;
/** The clips a dog plays on its way somewhere, also while it turns on the spot to set off. */
const GAITS: ReadonlySet<DogState['action']> = new Set<DogState['action']>(['walk', 'trot', 'run', 'carry']);

/**
 * Where a dog looks this frame: the player (the camera), unless the dog is on its way somewhere with the
 * player well behind its shoulder (PLAYER_ON_THE_WAY_RAD); a toy along its arc in the air where it is drawn
 * (tossArc.ts, so its eyes follow the toss), or lying out as a spot on the floor (lyingToyLook); a point on
 * the floor (FLOOR_LOOK_M up); or, on its way somewhere, straight ahead. Sitting up with nothing else to
 * look at, the player. Both eye heights are in world metres. The clip's last measurement (before the gaze
 * turns the head) refines only the toy aim. The forward aim stays steady through a gait or a rise.
 */
export function lookTargetFor(
  state: DogState, pose: DogPose, camera: Vector3, toys: World['toys'] = {}, simTime = 0,
  standingEye: number | null = null, measuredEye: number | null = null, layout: HomeLayout = HOME,
): Vector3 | null {
  // On its way: moving, turning to set off (a gait plays while it turns on the spot), or rising from a sit.
  const rising = state.action === 'sit' && state.posturePhase === 'exit';
  const onTheWay = pose.speed > 0.05 || rising || GAITS.has(state.action);
  if (state.lookAt === 'player') {
    const off = Math.atan2(camera.x - pose.x, camera.z - pose.z) - pose.heading;
    if (!onTheWay || Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) <= PLAYER_ON_THE_WAY_RAD) return camera.clone();
  }
  const at = state.lookAt === 'player' ? null : state.lookAt;
  if (at && 'toy' in at) {
    const toy = toys[at.toy];
    if (!toy) return null;
    // As in homeScene, lift is relative to the landing surface throughout a flight. A roll and a toy
    // lying out share the same aim, so the gaze stays level as the toy comes to rest.
    const flight = toy.inFlight && flightPoint(toy.inFlight, simTime);
    const point = flight ?? toy.pos;
    const surface = perchHeightAt(layout, toy.inFlight?.to ?? toy.pos);
    const eye = measuredEye ?? standingEye;
    const resting = lyingToyLook(eye === null ? null : eye - surface);
    const height = flight ? Math.max(resting, TOY_MIDDLE_M + flight.lift) : resting;
    return new Vector3(point.x, surface + height, point.z);
  }
  if (at) return new Vector3(at.x, FLOOR_LOOK_M, at.z);
  // Sitting up with nothing in particular to look at, it looks out at the player (a sitting dog always faces
  // out toward the viewer, sim brain seatedHeading, so this is a turn of the head at most): never left to its
  // clip's head, which in a long sit at rest is lowered and turned aside and reads as downcast (the calm
  // audit, 2026-12-18; the portrayal checklist, 8.2 head held low), nor looking level past the camera, its
  // eyes up from under its brow (the recordings after that fix).
  if (!onTheWay && state.posture === 'sit' && state.posturePhase === 'hold') return camera.clone();
  if (!onTheWay) return null;
  return new Vector3(pose.x + Math.sin(pose.heading) * LOOK_AHEAD_M, standingEye ?? 0.25, pose.z + Math.cos(pose.heading) * LOOK_AHEAD_M);
}
