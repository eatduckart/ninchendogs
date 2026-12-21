/** G8. Small additions to the existing mood and gaze, only in the selected close view. */
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { ActorFrame } from './dogActor';
import { moodChannels, type MoodChannels } from './moodLayer';

/** Ears and a wag as the camera comes in. A stroke takes over with its usual response. */
export function greetUpClose(base: MoodChannels, age: number, lean: number): MoodChannels {
  if (age >= 1.8) return base;
  const hello = Math.sin(Math.PI * age / 1.8) ** 2 * (1 - lean);
  return moodChannels({ ...base, earLift: base.earLift + 0.18 * hello, tailWag: base.tailWag + 0.2 * hello });
}

/** Follow the hand in the player's plane, never down to the touched point or round behind the head. */
export function towardHand({ state, pose, camera, hand, lookTarget }: ActorFrame): Vector3 | null {
  if (!state.petting || !hand || !camera || state.lookAt !== 'player' || !lookTarget ||
      Vector3.DistanceSquared(lookTarget, camera) > 1e-6) return lookTarget;
  const dx = camera.x - pose.x;
  const dz = camera.z - pose.z;
  const distance = Math.hypot(dx, dz);
  if (distance < 1e-4 || dx * Math.sin(pose.heading) + dz * Math.cos(pose.heading) < 0.8 * distance) return lookTarget;
  const across = ((hand.x - pose.x) * dz - (hand.z - pose.z) * dx) / distance;
  // A hand 12 cm to either side gives about eight degrees of turn at most.
  const turn = Math.max(-0.14, Math.min(0.14, 1.2 * across));
  return new Vector3(camera.x + turn * dz, camera.y, camera.z - turn * dx);
}
