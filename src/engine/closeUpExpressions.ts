/** G8. Small additions to the existing mood and gaze, only in the selected close view. */
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { ActorFrame } from './dogActor';
import { MOOD_RANGE, moodChannels, type MoodChannels } from './moodLayer';

const HELLO_S = 1.8;
const SLOW_PX_S = 120;
const LONG_S = 1.2;
const LIFT_S = 1 / MOOD_RANGE.bounceHz;

const pulse = (age: number, span: number) => age < span ? Math.sin(Math.PI * age / span) ** 2 : 0;

/** One greeting per visit and one answer as the hand lifts. Both ease over the ordinary petting pose. */
export function createCloseUpExpressions() {
  let greetingAge = 0;
  let strokeSince: number | null = null;
  let slowSeconds = 0;
  let answerAge = LIFT_S;
  return {
    beginVisit() {
      greetingAge = 0;
      strokeSince = null;
      slowSeconds = 0;
      answerAge = LIFT_S;
    },
    step({ state, pose, stroke, simDt, wallDt }: ActorFrame, base: MoodChannels, lean: number): MoodChannels {
      const upright = state.posture === 'stand' || state.posture === 'sit';
      // Give a sleeper time to rise. A later rest never restarts the greeting.
      if (upright || greetingAge > 0) greetingAge += wallDt;
      if (state.petting) {
        answerAge = LIFT_S;
        // One draw can span the end of one stroke and the start of another.
        if (state.petting.since !== strokeSince) slowSeconds = 0;
        strokeSince = state.petting.since;
        if (stroke && stroke.strokeSpeed >= 0 && stroke.strokeSpeed <= SLOW_PX_S) {
          // Measure the player's time, including at a different sim speed. A pause adds nothing.
          if (simDt > 0) slowSeconds += wallDt;
        } else if (stroke) slowSeconds = 0;
      } else {
        if (!stroke && slowSeconds >= LONG_S && simDt > 0) answerAge = 0;
        strokeSince = null;
        slowSeconds = 0;
        answerAge += wallDt;
      }
      if (!upright || state.holding) return base;
      const hello = pulse(greetingAge, HELLO_S) * (1 - lean);
      const happy = pulse(answerAge, LIFT_S);
      if (!hello && !happy) return base;
      const standing = state.posture === 'stand' && !state.posturePhase && pose.speed === 0;
      return moodChannels({
        ...base,
        earLift: base.earLift + 0.18 * hello,
        tailWag: base.tailWag + 0.2 * hello + 0.25 * happy,
        bounce: base.bounce + (standing ? 0.28 * happy : 0),
      });
    },
  };
}

/** Follow the hand in the player's plane, never down to the touched point or round behind the head. */
export function towardHand({ state, pose, camera, hand, lookTarget, stroke }: ActorFrame): Vector3 | null {
  if (!state.petting || stroke?.source === 'key' || !hand || !camera || state.lookAt !== 'player' || !lookTarget ||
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
