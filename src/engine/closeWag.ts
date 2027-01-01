/**
 * G20. How a dog seen from near enjoys a long, slow stroke, over the ordinary petting answer. After a
 * while a soft wag begins; the whole body sways a little with it, so that it shows from the front, where
 * the tail is hidden. It comes and goes like a dog's own, never on a beat, and as the hand lifts there is
 * one small happy answer. The feet stay where they are: the sway turns about the floor between them.
 */
import type { ActorFrame } from './dogActor';
import { MOOD_RANGE, type MoodChannels } from './moodLayer';

/** The dog is three to four times as large here as in the room, and so is a slow hand's way over it. */
const SLOW_PX_S = 300;
/** Quicker than that for this long, and it was no slow stroke. One hasty report is not. */
const QUICK_S = 0.25;
/** Seconds of slow stroking before the wag begins. */
const LONG_S = 2;
/** How quickly the wag comes in, and goes, per second. */
const COME_RATE = 1.6;
const GO_RATE = 3.5;
/** The answer as the hand lifts: one bounce. */
const LIFT_S = 1 / MOOD_RANGE.bounceHz;
const TAIL = 0.35;
const HOP = 0.8;
const EARS = 0.5;
const HEAD = 0.35;
/** The sway at its fullest, two degrees: about 1.5 cm at the head, under 3 mm at the feet. */
const SWAY_RAD = 0.035;
/** One sway to and fro for every two of the tail. */
const SWAY_HZ = MOOD_RANGE.wagHz / 2;

export interface CloseWag {
  readonly channels: MoodChannels;
  /** One small hop as the hand lifts, 0..1 of the spring of an excited mood (MOOD_RANGE.bounce): up once and down once. */
  readonly hop: number;
  /** A roll of the body about the floor under it, radians. */
  readonly sway: number;
}

/** How full the wag is just now, 0.25..1: two slow waves that do not line up, so a long stroke is not a loop. */
const mood = (t: number): number => 0.625 + 0.375 * Math.sin(0.83 * t) * Math.sin(0.31 * t + 1.1);

export function createCloseWag() {
  let since: number | null = null;
  let slowSeconds = 0;
  let quickSeconds = 0;
  let weight = 0;
  let wagging = 0;
  let phase = 0;
  let liftAge = LIFT_S;
  let hops = false;
  return {
    step({ state, pose, stroke, simDt, wallDt, reducedMotion, near }: Pick<ActorFrame, 'state' | 'pose' | 'stroke' | 'simDt' | 'wallDt' | 'reducedMotion' | 'near'>, base: MoodChannels): CloseWag {
      const upright = state.posture === 'stand' || state.posture === 'sit';
      const ready = !!near && upright && (!state.posturePhase || state.posturePhase === 'hold') && !state.holding && pose.speed === 0;
      if (state.petting) {
        if (state.petting.since !== since) slowSeconds = quickSeconds = 0;
        since = state.petting.since;
        // The player's own time. A pause adds nothing.
        const spent = stroke && simDt > 0 ? wallDt : 0;
        quickSeconds = stroke && stroke.strokeSpeed > SLOW_PX_S ? quickSeconds + spent : 0;
        slowSeconds = quickSeconds > QUICK_S ? 0 : slowSeconds + spent;
      } else {
        if (since !== null && ready && slowSeconds >= LONG_S && simDt > 0) {
          liftAge = 0;
          hops = state.posture === 'stand';
        }
        since = null;
        slowSeconds = 0;
      }
      const on = ready && slowSeconds >= LONG_S;
      weight += ((on ? 1 : 0) - weight) * (1 - Math.exp(-(on ? COME_RATE : GO_RATE) * wallDt));
      if (weight < 1e-3 && !on) {
        weight = 0;
        wagging = 0;
      } else if (simDt > 0) wagging += wallDt;
      phase = (phase + wallDt * 2 * Math.PI * SWAY_HZ) % (2 * Math.PI);
      // The camera leaves, or the dog sets off: it is over from where it is, down the far side of the same rise.
      if (!ready) liftAge = Math.max(liftAge, LIFT_S - liftAge);
      const answering = liftAge < LIFT_S ? Math.sin(Math.PI * liftAge / LIFT_S) ** 2 : 0;
      // (It ends in a pause too, so that nobody is left part-way up.)
      liftAge += wallDt;
      if (weight === 0 && answering === 0) return { channels: base, sway: 0, hop: 0 };
      const full = weight * mood(wagging);
      return {
        channels: {
          ...base,
          tailWag: Math.min(1, base.tailWag + TAIL * Math.max(full, answering)),
          earLift: Math.min(1, base.earLift + EARS * answering),
          headPitch: Math.min(1, base.headPitch + HEAD * answering),
        },
        hop: hops && !reducedMotion ? HOP * answering : 0,
        sway: reducedMotion ? 0 : SWAY_RAD * full * Math.sin(phase),
      };
    },
  };
}
