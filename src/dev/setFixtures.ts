import { onTestFinished } from 'vitest';
import { GATE_SWITCHES, type GameFeatures } from '../config/gates';
import { RELEASE_SET } from './releaseSet';

/** The same comparisons must hold as more choices become usual. */
export const differentSets = [
  { name: 'distinct', defaults: {}, status: 'set' },
  { name: 'partly equal', defaults: { 'care.foodLook': 'pieces' }, status: 'set' },
] as const;

export const setCases = [
  ...differentSets,
  { name: 'equal', defaults: RELEASE_SET, status: 'today' },
] as const;

/** Swap in copies for this test only. The actual choices and the storage functions stay intact. */
export function useSetDefaults(defaults: GameFeatures): void {
  const choices: Readonly<Record<string, string | undefined>> = defaults;
  const original = [...GATE_SWITCHES];
  onTestFinished(() => { Object.assign(GATE_SWITCHES, original); });
  Object.assign(GATE_SWITCHES, original.map((sw) =>
    sw.key in RELEASE_SET ? { ...sw, decided: choices[sw.key] } : sw,
  ));
}
