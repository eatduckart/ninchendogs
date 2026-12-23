import type { DogId } from '../dogs/types';
import type { Intent } from '../sim/types';

const SLOW_PX_S = 120;

type Pet = Extract<Intent, { kind: 'pet' }>;
type Stroke =
  | { readonly kind: 'single'; readonly sinceMs: number; readonly strokeSpeed: number }
  | { readonly kind: 'overlap' };
type ContactEnd =
  | { dog: DogId; kind: 'single'; heldMs: number }
  | { dog: DogId; kind: 'overlap' };

/** A pet intent can end on cancellation. Only a separate lift signal can answer it. */
export function createRoomStrokes() {
  const down = new Map<DogId, { count: number; stroke: Stroke | null; slowSinceMs: number | null }>();
  let closeUp = false;
  let paused = false;
  let lifts: Map<DogId, number> | undefined;

  function interrupt() {
    lifts = undefined;
    // Count through the interruption so a late end cannot finish a new stroke.
    for (const contact of down.values()) contact.stroke = null;
  }

  return {
    /** A rebuilt home can drop contacts without sending their ends. */
    reset() {
      down.clear();
      lifts = undefined;
      closeUp = false;
    },
    setPaused(value: boolean) {
      paused = value;
      if (paused) interrupt();
    },
    /** Take each marked lift’s uninterrupted slow milliseconds for one draw only. */
    takeLifts(): ReadonlyMap<DogId, number> | undefined {
      const result = lifts;
      lifts = undefined;
      return result;
    },
    setCloseUp(open: boolean) {
      closeUp = open;
      if (open) interrupt();
    },
    current(dog: DogId) {
      return down.get(dog)?.stroke ?? null;
    },
    /** Only active play advances nowMs. */
    pet({ dog, phase, strokeSpeed }: Pet, nowMs: number, end?: 'lift' | 'interrupted'): ContactEnd | null {
      // Any later contact supersedes an undrawn lift on this dog.
      lifts?.delete(dog);
      const slow = strokeSpeed >= 0 && strokeSpeed <= SLOW_PX_S;
      const contact = down.get(dog);
      if (phase === 'start') {
        if (contact) {
          // Without a source, even the last remaining hand has no reliable speed.
          contact.count++;
          if (contact.stroke) contact.stroke = { kind: 'overlap' };
        } else {
          const stroke = closeUp || paused ? null : { kind: 'single' as const, sinceMs: nowMs, strokeSpeed };
          down.set(dog, { count: 1, stroke, slowSinceMs: slow ? nowMs : null });
        }
        return null;
      }
      if (!contact) return null;
      const { stroke } = contact;
      if (phase === 'move') {
        if (stroke?.kind === 'single') {
          contact.stroke = { ...stroke, strokeSpeed };
          contact.slowSinceMs = slow ? contact.slowSinceMs ?? nowMs : null;
        }
        return null;
      }
      contact.count--;
      if (contact.count > 0) return null;
      down.delete(dog);
      if (!stroke) return null;
      if (stroke.kind === 'overlap') return { dog, kind: stroke.kind };
      const heldMs = nowMs - stroke.sinceMs;
      if (end === 'lift' && slow && contact.slowSinceMs !== null) {
        (lifts ??= new Map()).set(dog, nowMs - contact.slowSinceMs);
      }
      return { dog, kind: stroke.kind, heldMs };
    },
  };
}
