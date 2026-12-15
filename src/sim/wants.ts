/**
 * Wants are gentle and mild (guardrail 2): they rise only with sim time during active play,
 * never above WANT_CAP, and care eases them. Nothing here reads a clock, so time away from
 * the game cannot change a want.
 */
import { WANT_IDS, type WantId } from '../game/ids';
import { clamp } from './math';
import { WANT_CAP, type DogState } from './types';

export type Wants = Readonly<Record<WantId, number>>;

/** A want at or above this is worth showing ("ready for a snack"). */
export const NOTICE_AT = 0.45;

/**
 * Every session starts the same calm way, content to mildly ready, whatever happened before
 * and however long ago: all below NOTICE_AT.
 */
const START: Wants = { snack: 0.22, drink: 0.16, attention: 0.26, play: 0.24, rest: 0.1, tidy: 0 };

export function initialWants(): Wants {
  return { ...START };
}

export const clampWant = (v: number): number => (Number.isFinite(v) ? clamp(v, 0, WANT_CAP) : 0);

/** Rates are per minute of play (DogPack.wantRates); `dt` is sim seconds. */
export function riseWants(wants: Wants, ratesPerMinute: Wants, dt: number): Wants {
  const out = {} as Record<WantId, number>;
  for (const id of WANT_IDS) out[id] = clampWant(wants[id] + (Math.max(0, ratesPerMinute[id]) / 60) * dt);
  return out;
}

/** Lowers one want by `amount` (care, food, play, rest); never below zero. */
export function easeWant(wants: Wants, want: WantId, amount: number): Wants {
  return { ...wants, [want]: clampWant(wants[want] - Math.max(0, amount)) };
}

/**
 * The single most noticeable want at or above NOTICE_AT, or null when the dog is content.
 * `tidy` is for washing (January) and is not shown yet. Ties go to the earlier WANT_IDS entry.
 */
export function noticeableWant(dog: Pick<DogState, 'wants'>): WantId | null {
  let best: WantId | null = null;
  let level = NOTICE_AT;
  for (const id of WANT_IDS) {
    if (id === 'tidy') continue;
    const v = dog.wants[id];
    if (v >= level && (best === null || v > level)) {
      best = id;
      level = v;
    }
  }
  return best;
}
