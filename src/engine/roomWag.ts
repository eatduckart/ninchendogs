import type { ActorFrame } from './dogActor';
import { MOOD_RANGE, type MoodChannels } from './moodLayer';
import type { CloseUpStroke } from './types';

type RoomFrame = Pick<ActorFrame, 'state' | 'simDt' | 'wallDt' | 'camera' | 'lookTarget'> & {
  readonly stroke: CloseUpStroke | null;
};

const SLOW_PX_S = 120;
const LONG_S = 1.2;
const WAG_S = 2 / MOOD_RANGE.wagHz;
const pulse = (age: number) => 0.25 * Math.sin(Math.PI * age / WAG_S) ** 2;

/** One answer per slow stroke. Apply before the pack's seated tail adjustment. */
export function createRoomWag() {
  let since: number | null = null;
  let slowSeconds = 0;
  let age = WAG_S;
  let added = 0;
  return {
    step({ state, stroke, wallDt, simDt, camera, lookTarget }: RoomFrame, base: MoodChannels): MoodChannels {
      if (state.petting) {
        age = WAG_S;
        if (state.petting.since !== since) slowSeconds = 0;
        since = state.petting.since;
        if (stroke && stroke.strokeSpeed >= 0 && stroke.strokeSpeed <= SLOW_PX_S) {
          if (simDt > 0) slowSeconds += wallDt;
        } else if (stroke) slowSeconds = 0;
        return base;
      }

      if (!stroke && slowSeconds >= LONG_S && simDt > 0) {
        age = 0;
        added = 0;
      }
      since = null;
      slowSeconds = 0;
      if (age >= WAG_S) return base;

      const upright = state.posture === 'stand' || state.posture === 'sit';
      const attending = state.lookAt === 'player' && camera && lookTarget?.equals(camera);
      // The pulse has equal height at mirrored times. Move to its falling side
      // if attention changes, so it continues from the same amount and only eases out.
      if (!upright || state.holding || !attending) age = Math.max(age, WAG_S - age);
      const before = pulse(age);
      age += wallDt;
      if (age >= WAG_S) return base;
      const next = pulse(age);
      // A lively tail can leave less room than the pulse asks for. Grow only by
      // this step's rise, then ease out from the amount that actually fit.
      const extra = next >= before ? added + (next - before) : added * (next / before);
      const tailWag = Math.min(1, base.tailWag + extra);
      added = tailWag - base.tailWag;
      return added > 0 ? { ...base, tailWag } : base;
    },
  };
}
