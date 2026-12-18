/**
 * Eyelids as whole poses. A model's lid keys form a ladder (slightly closed .. closed), and each
 * key is a complete lid shape measured from rest, so two of them shown together add up past
 * closed. Several sources ask for lids at once: the playing clip (some clips blink on their own),
 * the expression (a sleepy mood, a stroke on the head) and the ambient blink. Each makes one
 * whole pose: every lid key plus the shapes that move with the lids in the model's authored
 * blink (an eye surface that settles back as the lid comes down, say). The engine shows the
 * most closed of those poses as it is, never a mix of their keys.
 *
 * Which companion values go with which pose: the clip's own pose and the authored blink's own
 * carry theirs. An expression lowers the lids only and leaves those shapes as the clip has them,
 * so a resting sleepy or petted eye looks just as it always has; they move only while a blink
 * shows.
 *
 * Pure numbers here: no Babylon, no dog. The dog actor measures a layout from the pack and the
 * model.
 */
import { lidWeights } from './vitals';

export interface EyeLayout {
  /** Lid closure in steps, mildest first; a step's names show together (one per eye on some rigs). */
  readonly steps: readonly (readonly string[])[];
  /** Shapes that move with the lids in the authored blink, besides the lid keys. */
  readonly companions: readonly string[];
  /** Every name a pose sets: each step's names in order, then the companions. */
  readonly names: readonly string[];
}

/** One value per `EyeLayout.names` entry. */
export type EyePose = readonly number[];

export function eyeLayout(steps: readonly (readonly string[])[], companions: readonly string[]): EyeLayout {
  const stepNames = steps.flat();
  const extra = [...new Set(companions)].filter((name) => !stepNames.includes(name));
  return { steps, companions: extra, names: [...stepNames, ...extra] };
}

/**
 * How closed a pose's lids are, 0 open .. 1 closed: each step counts in full at closure
 * (i + 1) / steps, the inverse of `lidWeights`. Where a step has a key per eye, the more
 * closed eye counts.
 */
export function poseClosure(layout: EyeLayout, pose: EyePose): number {
  const count = layout.steps.length;
  if (!count) return 0;
  let closure = 0;
  let at = 0;
  layout.steps.forEach((names, i) => {
    let shown = 0;
    for (let k = 0; k < names.length; k++) shown = Math.max(shown, pose[at + k] ?? 0);
    at += names.length;
    closure += (shown * (i + 1)) / count;
  });
  return Math.min(1, Math.max(0, closure));
}

/** A pose's companion values, in `EyeLayout.companions` order. */
export function companionsOf(layout: EyeLayout, pose: EyePose): number[] {
  return pose.slice(layout.names.length - layout.companions.length);
}

/**
 * The whole pose for a lid closure of 0..1: the lid steps cross-faded as `lidWeights` does,
 * with the companion shapes as given (the clip's own: lowering the lids leaves them be).
 */
export function stepPose(layout: EyeLayout, closure: number, companions: readonly number[]): number[] {
  const weights = lidWeights(closure, layout.steps.length);
  const lids = layout.steps.flatMap((names, i) => names.map(() => weights[i]));
  return [...lids, ...layout.companions.map((_, k) => companions[k] ?? 0)];
}

/**
 * The pose to show this frame: the most closed of the clip's own, the expression's and the
 * blink's (either of the last two may be absent), as it is. On a tie the clip's own stands,
 * then the expression's, so a blink shows only once it closes the lids further than both.
 * Null when the clip's own pose stands and nothing needs writing.
 */
export function shownEyes(layout: EyeLayout, clip: EyePose, expression: EyePose | null, blink: EyePose | null): EyePose | null {
  let best: EyePose | null = null;
  let bestClosure = poseClosure(layout, clip);
  for (const pose of [expression, blink]) {
    if (!pose) continue;
    const closure = poseClosure(layout, pose);
    if (closure > bestClosure) {
      best = pose;
      bestClosure = closure;
    }
  }
  return best;
}
