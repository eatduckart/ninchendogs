/**
 * Which authored clip a dog shows, and where in it, for the action the sim asked for.
 * Pure: the sim's clock and the pack's bindings in, a cue out.
 *
 * One-shots and posture phases are seeked from sim time, so a stalled frame or a paused game
 * never lets them drift. Gaits integrate their own phase, with playback rate matched to the
 * travel speed, so paws keep pace with the ground whatever speed the sim chooses.
 */
import type { ActionBinding, ActionId } from '../dogs/types';
import type { DogState } from '../sim/types';

export type PosturePhase = 'enter' | 'hold' | 'exit';
type ActionTiming = Pick<DogState, 'action' | 'actionStartedAt' | 'posturePhase'>;

/**
 * When the posture phase now showing began. The first phase of an action is timed from
 * actionStartedAt. A later phase of the same action starts when it is first seen, which also
 * works if the sim re-stamps actionStartedAt at every phase (that reads as a new action).
 */
export interface PostureClock {
  readonly action: ActionId;
  readonly startedAt: number;
  readonly phase: PosturePhase | null;
  readonly phaseStartedAt: number;
}

export function advancePostureClock(clock: PostureClock | null, state: ActionTiming, t: number): PostureClock {
  if (!clock || clock.action !== state.action || clock.startedAt !== state.actionStartedAt) {
    return { action: state.action, startedAt: state.actionStartedAt, phase: state.posturePhase, phaseStartedAt: state.actionStartedAt };
  }
  if (clock.phase === state.posturePhase) return clock;
  return { ...clock, phase: state.posturePhase, phaseStartedAt: Math.max(clock.phaseStartedAt, t) };
}

/**
 * A request for one clip. `id` names one playing instance: a re-issued one-shot restarts (new
 * id), while a gait that carries on keeps its stride (same id).
 */
export type Cue =
  | { readonly kind: 'seek'; readonly id: string; readonly clip: string; readonly time: number; readonly loop: boolean }
  | { readonly kind: 'gait'; readonly id: string; readonly clip: string; readonly rate: number };

/** Below this the stride would read as a slide; above it, as a scramble. */
export const GAIT_RATE = { min: 0.15, max: 2 } as const;

export function gaitRate(speed: number, metresPerSecond: number): number {
  const ratio = Number.isFinite(speed) ? speed / metresPerSecond : 1;
  return Math.min(GAIT_RATE.max, Math.max(GAIT_RATE.min, ratio));
}

export function cueFor(binding: ActionBinding, clock: PostureClock, t: number, speed: number): Cue {
  const since = Math.max(0, t - clock.startedAt);
  switch (binding.kind) {
    case 'loop': {
      const clip = binding.clip.clip;
      const mps = binding.metresPerSecond;
      if (mps !== undefined && mps > 0) return { kind: 'gait', id: `gait:${clip}`, clip, rate: gaitRate(speed, mps) };
      return { kind: 'seek', id: `loop:${clip}@${clock.startedAt}`, clip, time: since, loop: true };
    }
    case 'once': {
      const clip = binding.clip;
      return { kind: 'seek', id: `once:${clip.clip}@${clock.startedAt}`, clip: clip.clip, time: Math.min(since, clip.seconds), loop: false };
    }
    case 'posture': {
      const phase = clock.phase ?? 'hold';
      const clip = binding[phase];
      const elapsed = Math.max(0, t - clock.phaseStartedAt);
      const id = `${phase}:${clip.clip}@${clock.startedAt}`;
      return phase === 'hold'
        ? { kind: 'seek', id, clip: clip.clip, time: elapsed, loop: true }
        : { kind: 'seek', id, clip: clip.clip, time: Math.min(elapsed, clip.seconds), loop: false };
    }
  }
}

/** Seconds into a clip of the given length: loops wrap, one-shots hold their first or last frame. */
export function clipTime(time: number, duration: number, loop: boolean): number {
  if (!(duration > 0) || !Number.isFinite(time)) return 0;
  if (!loop) return Math.min(duration, Math.max(0, time));
  const wrapped = time % duration;
  return wrapped < 0 ? wrapped + duration : wrapped;
}
