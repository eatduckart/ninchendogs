/**
 * A read-only view of what a dog is busy with and why, for dev tools and motion audits. The mind
 * stays opaque to everything outside src/sim; this is the one place that reads it for display.
 * Pure: it copies plain values and changes nothing.
 */
import type { MoodId } from '../dogs/types';
import type { DogState, LookTarget } from './types';
import type { Mind } from './state';

export interface MindReadout {
  /** The routine running (idle, toy, rest...), its stage when it has one, and its deadline. */
  readonly routine: { readonly kind: string; readonly stage: string | null; readonly until: number } | null;
  /** A short-lived mood after a moment, and when it ends. */
  readonly moodHold: { readonly mood: MoodId; readonly until: number } | null;
  /** A short glance that overrides the routine's gaze, and when it ends. */
  readonly glance: { readonly at: LookTarget; readonly until: number } | null;
  /** The posture machine: the one-shot showing, what waits, and when the running phase ends. */
  readonly body: { readonly gesture: string | null; readonly queue: readonly string[]; readonly until: number; readonly contactAt: number } | null;
}

const isMind = (value: unknown): value is Mind =>
  typeof value === 'object' && value !== null && 'routine' in value && 'body' in value;

export function mindReadout(dog: DogState): MindReadout {
  const mind = dog.mind;
  if (!isMind(mind)) return { routine: null, moodHold: null, glance: null, body: null };
  const routine = mind.routine;
  const stage = 'stage' in routine && typeof routine.stage === 'string' ? routine.stage : null;
  return {
    routine: { kind: routine.kind, stage, until: routine.until },
    moodHold: mind.moodHold ? { ...mind.moodHold } : null,
    glance: mind.glance ? { ...mind.glance } : null,
    body: { gesture: mind.body.gesture, queue: [...mind.body.queue], until: mind.body.until, contactAt: mind.body.contactAt },
  };
}
