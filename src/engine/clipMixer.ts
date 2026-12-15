/**
 * Cross-fades between clips. Pure: each frame takes the previous mix and the new cue and returns
 * the next mix. The weights always sum to one, and the very first clip shows at full weight, so
 * the bind pose is never blended in.
 */
import type { Cue } from './clipTiming';

export const BLEND_SECONDS = 0.25;
/** A contribution this small is invisible; dropping it keeps the sampler's work bounded. */
const MIN_WEIGHT = 1e-3;
/** Rapid changes can stack fades; the oldest, faintest ones give way first. */
const MAX_SOURCES = 3;

export interface MixSource {
  readonly id: string;
  readonly clip: string;
  /** Seconds into the clip (loops are wrapped by the sampler). */
  readonly time: number;
  readonly loop: boolean;
  /** Clip seconds per sim second while this source plays on without a cue (0 holds the pose). */
  readonly rate: number;
  readonly weight: number;
}

export interface MixState {
  readonly sources: readonly MixSource[];
  readonly target: string | null;
}

export const EMPTY_MIX: MixState = { sources: [], target: null };

export interface MixStep {
  /** Sim seconds since the last frame: moves clips, freezes with the sim. */
  readonly simDt: number;
  /** Real seconds since the last frame: moves the fade itself. */
  readonly wallDt: number;
  readonly durationOf: (clip: string) => number;
  readonly blendSeconds?: number;
}

/** A new gait picks up the stride where the old one was, so a change of pace keeps its footing. */
function carriedGaitTime(previous: MixSource | null, clip: string, durationOf: (clip: string) => number): number {
  if (!previous || previous.rate <= 0 || !previous.loop) return 0;
  const from = durationOf(previous.clip);
  const to = durationOf(clip);
  if (!(from > 0) || !(to > 0)) return 0;
  const phase = ((previous.time / from) % 1 + 1) % 1;
  return phase * to;
}

export function stepMix(state: MixState, cue: Cue, step: MixStep): MixState {
  const blend = step.blendSeconds ?? BLEND_SECONDS;
  const existing = state.sources.find((s) => s.id === cue.id) ?? null;
  const previousTarget = state.sources.find((s) => s.id === state.target) ?? null;
  // Sources fading out carry on as they were: a fading stride keeps stepping, a pose holds.
  let others = state.sources
    .filter((s) => s.id !== cue.id)
    .map((s) => ({ ...s, time: s.time + step.simDt * s.rate }));

  let time: number;
  let rate: number;
  let loop: boolean;
  if (cue.kind === 'seek') {
    time = cue.time;
    rate = cue.loop ? 1 : 0;
    loop = cue.loop;
  } else {
    time = existing ? existing.time + step.simDt * cue.rate : carriedGaitTime(previousTarget, cue.clip, step.durationOf);
    rate = cue.rate;
    loop = true;
  }

  const othersTotal = others.reduce((sum, s) => sum + s.weight, 0);
  let weight: number;
  if (othersTotal <= MIN_WEIGHT) {
    others = [];
    weight = 1;
  } else {
    weight = Math.min(1, (existing?.weight ?? 0) + Math.max(0, step.wallDt) / blend);
    const share = (1 - weight) / othersTotal;
    others = others.map((s) => ({ ...s, weight: s.weight * share })).filter((s) => s.weight > MIN_WEIGHT);
    others.sort((a, b) => b.weight - a.weight);
    others = others.slice(0, MAX_SOURCES - 1);
    weight = 1 - others.reduce((sum, s) => sum + s.weight, 0);
  }
  const target: MixSource = { id: cue.id, clip: cue.clip, time, loop, rate, weight };
  return { sources: [...others, target], target: cue.id };
}
