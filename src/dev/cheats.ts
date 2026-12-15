/**
 * The panel's side of the sandbox rule, plus helpers that keep cheats inside the gentle
 * range. Pure apart from the hooks passed in, so the rule is unit-tested.
 */
import { WANT_IDS, type WantId } from '../game/ids';
import { WANT_CAP } from '../sim/types';
import type { DevHooks } from './types';

export type Wants = Readonly<Record<WantId, number>>;

/**
 * Runs `cheat` only once this session writes to the sandbox save. If the sandbox cannot be
 * entered, nothing happens and false comes back: a cheat must never reach the real save.
 */
export function runCheat(hooks: Pick<DevHooks, 'inSandbox' | 'enterSandbox'>, cheat: () => void): boolean {
  if (!hooks.inSandbox()) hooks.enterSandbox();
  if (!hooks.inSandbox()) return false;
  cheat();
  return true;
}

/** Whether the sandbox is in use, read without throwing (a hook that cannot answer reads as no). */
export function readSandbox(hooks: Pick<DevHooks, 'inSandbox'>): boolean {
  try {
    return hooks.inSandbox();
  } catch {
    return false;
  }
}

/** Wants stay within 0..WANT_CAP even from the dev panel (guardrail 2). */
export function clampWant(level: number): number {
  return Number.isFinite(level) ? Math.min(WANT_CAP, Math.max(0, level)) : 0;
}

/** Every want at one level, e.g. all ready (WANT_CAP) or all clear (0). */
export function allWants(level: number): Wants {
  const value = clampWant(level);
  return Object.fromEntries(WANT_IDS.map((id) => [id, value])) as Record<WantId, number>;
}

/** A copy of `wants` with one want changed, clamped. */
export function withWant(wants: Wants, want: WantId, level: number): Wants {
  return { ...wants, [want]: clampWant(level) };
}

/** Attentive is a 0..1 boost that is never negative. */
export function clampAttentive(level: number): number {
  return Number.isFinite(level) ? Math.min(1, Math.max(0, level)) : 0;
}
