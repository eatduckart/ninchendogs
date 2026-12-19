/**
 * How low a dog's face may be drawn, for every dog alike: the floor under the face that the gaze (look.ts)
 * holds while a clip carries the head up. Pure numbers; the dog actor applies them.
 *
 * Why: the frame audits found a face pitched 7 to 16 degrees below level as a dog looked at something
 * on the floor (and lower still as it sat or rose from a sit). From the high home camera the brow then
 * covers the top of the eyes, so they read hooded, looking up from under the brow: a head carried low
 * (the portrayal checklist, 8.2 and 8.3), even with every lid shape open. What decides the read is how
 * far below the line from the head to the camera the face points: about 8 degrees read open and
 * attentive, 18 to 19 still open, 27 to 31 hooded.
 *
 * The camera stands 8 to 17 degrees above a dog's head at the follow camera's near framing and 31 to 42
 * at its far one (the whole floor: held under reduced motion and while a toss is widened for) on a
 * portrait phone (scenes/home/camera.ts; less on wider screens). So, while the
 * face is turned toward the camera, it is held no more than FACE_BELOW_CAMERA_MAX_RAD below that line,
 * as far as its reach up allows (the look's 12 degrees, 24 while it looks at the player); and facing
 * any way, never lower than FACE_LEVEL_MIN_RAD, just under level.
 *
 * The floor lifts the head on top of its clip rather than holding it still (look.ts): the clip's own
 * quicker motion (a gait's nod, a gesture, a breath) still shows, and only a pose held low for longer
 * than about FACE_SETTLE_S is raised to the floor, with its quicker motion showing around it (at most
 * FACE_DIP_RAD below it and FACE_OVER_RAD above). The lift raises a face no faster than
 * FACE_RAISE_RAD_S, and the floor itself comes down no faster than FACE_LOWER_RAD_S, so the head never
 * tosses up after a meal nor drops as a dog turns away.
 */
import type { ActionId } from '../dogs/types';

const DEG = Math.PI / 180;

/** The most a face turned toward the camera points below the line from its head to the camera. */
export const FACE_BELOW_CAMERA_MAX_RAD = 20 * DEG;
/** The lowest a face in a head-up clip points, facing any way and whatever the camera: just under level. */
export const FACE_LEVEL_MIN_RAD = -3 * DEG;
/** Turned this close to the camera across the floor, the face is held to the camera line in full... */
export const FACE_TOWARD_RAD = 60 * DEG;
/** ...easing off until, this far round, only FACE_LEVEL_MIN_RAD holds (the eyes are then out of view). */
export const FACE_AWAY_RAD = 100 * DEG;
/**
 * The quickest the floor under a face comes down, radians a second (20 degrees a second), as a dog turns
 * away from the camera or its gaze moves to the floor: the audits found a head dropping 20 degrees in
 * 0.4 s as a dog rose and turned away, which reads as a head let fall.
 */
export const FACE_LOWER_RAD_S = 20 * DEG;
/**
 * The quickest the floor's lift raises a face, radians a second (90 degrees a second), on top of what its
 * clip does: coming up from the bowl or a sniff, the head rises with its clip and then settles up to the
 * floor, with no sudden toss of the head (a toss can read as startled).
 */
export const FACE_RAISE_RAD_S = 90 * DEG;
/**
 * How long a clip may carry the head lower before the lift raises it to the floor, seconds (the time
 * constant of the clip's slow level, look.ts): quicker motion (a gait's nod, a gesture) still shows.
 */
export const FACE_SETTLE_S = 0.6;
/**
 * How far a clip's own quicker motion may carry a lifted face below the floor, radians (3 degrees): enough
 * for a gait's nod or a breath to show, never a dip of the head (the audits found rising from a sit
 * lowering the head about 9 degrees on its way up).
 */
export const FACE_DIP_RAD = 3 * DEG;
/**
 * How far a clip's quicker motion may carry a lifted face above the floor, radians (1 degree): coming up
 * from the bowl or a sniff, the head settles up to the floor without passing it.
 */
export const FACE_OVER_RAD = 1 * DEG;
/**
 * How far up from level a face may reach while the dog looks at the player (the camera), in place of
 * the look's ordinary 12 degrees (look.ts LOOK_LIMITS): the wide camera stands 36 to 44 degrees above a
 * dog at the player's feet, and a face held at 12 degrees points 24 to 32 degrees below the viewer, its
 * eyes hooded. At 24 degrees it meets the viewer within FACE_BELOW_CAMERA_MAX_RAD. Every other gaze
 * keeps the ordinary reach.
 */
export const EYE_CONTACT_UP_RAD = 24 * DEG;
/**
 * Looking at the player, the face reaches up only as far as it takes to point this far below the line
 * to the camera (no less than the ordinary reach, no more than EYE_CONTACT_UP_RAD): a gentle look up at
 * the viewer, near the angle the audits read as open and attentive (about 8 degrees), never the nose
 * pushed up past the lens. (At 10 degrees the follow framing's audit still read the eyes as under the
 * brow while a dog sat looking up at the player.)
 */
export const EYE_CONTACT_BELOW_RAD = 6 * DEG;

/** How far a face looking at the player may reach up, with the camera `cameraUp` above level from its head. */
export function eyeContactReach(cameraUp: number, ordinary: number): number {
  return Math.min(EYE_CONTACT_UP_RAD, Math.max(ordinary, cameraUp - EYE_CONTACT_BELOW_RAD));
}

/** The camera's height above level (radians) seen from a head at `head`, or null without a camera. */
export function cameraUpFrom(head: Point3, camera: Point3 | null): number | null {
  if (!camera) return null;
  return Math.atan2(camera.y - head.y, Math.hypot(camera.x - head.x, camera.z - head.z));
}

/**
 * Clips that carry the head up, where the floor under the face holds: standing, moving, sitting
 * (settling, holding and rising) and the quick head-up one-shots. Never the ones that lower the head on
 * purpose: sniffing, eating, drinking, chewing, picking up or setting down a toy, lying down, napping,
 * a stretch, a shake, a yawn, being petted (leaning into the hand) or a play bow.
 */
export const FACE_UP_ACTIONS: ReadonlySet<ActionId> = new Set<ActionId>(['idle', 'walk', 'trot', 'run', 'carry', 'sit', 'wag', 'bark', 'look_around', 'greet']);

/**
 * Clips where a dog rests low but lifts its head to look at something: lying down. While it looks at
 * something (a toy, a bowl, another dog), the face is kept from pointing below level
 * (FACE_LEVEL_MIN_RAD; no camera line, as a resting dog is not posing for the viewer); looking at
 * nothing, the clip rests the head as it was made.
 */
export const FACE_LEVEL_WHILE_LOOKING: ReadonlySet<ActionId> = new Set<ActionId>(['lie']);

export interface Point3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

const clamp = (x: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, x));

/**
 * The lowest the face may point this frame (radians above level), for a head at `head` whose face points
 * along `face` (world, any length), seen from `camera` (null: no camera, only FACE_LEVEL_MIN_RAD). Not
 * capped by the reach up: the look holds the face as near as its upward limit allows.
 */
export function faceFloor(head: Point3, face: Point3, camera: Point3 | null): number {
  if (!camera) return FACE_LEVEL_MIN_RAD;
  const dx = camera.x - head.x, dz = camera.z - head.z;
  const flat = Math.hypot(dx, dz), faceFlat = Math.hypot(face.x, face.z);
  if (flat < 1e-6 || faceFlat < 1e-6) return FACE_LEVEL_MIN_RAD;
  const cameraUp = Math.atan2(camera.y - head.y, flat);
  const lift = Math.max(0, cameraUp - FACE_BELOW_CAMERA_MAX_RAD - FACE_LEVEL_MIN_RAD);
  const across = Math.acos(clamp((face.x * dx + face.z * dz) / (faceFlat * flat), -1, 1));
  const u = clamp((FACE_AWAY_RAD - across) / (FACE_AWAY_RAD - FACE_TOWARD_RAD), 0, 1);
  return FACE_LEVEL_MIN_RAD + lift * u * u * (3 - 2 * u);
}
