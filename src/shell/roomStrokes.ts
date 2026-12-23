import type { DogId } from '../dogs/types';
import type { Intent } from '../sim/types';

type Pet = Extract<Intent, { kind: 'pet' }>;
type Stroke =
  | { readonly kind: 'single'; readonly sinceMs: number; readonly strokeSpeed: number }
  | { readonly kind: 'overlap' };
type ContactEnd =
  | { dog: DogId; kind: 'single'; heldMs: number }
  | { dog: DogId; kind: 'overlap' };

/** The last contact ending can also mean cancellation. These intents cannot tell us which. */
export function createRoomStrokes() {
  const down = new Map<DogId, { count: number; stroke: Stroke | null }>();
  let closeUp = false;
  return {
    setCloseUp(open: boolean) {
      closeUp = open;
      // Keep counting through a change of view so a late end cannot finish a new stroke.
      if (open) for (const contact of down.values()) contact.stroke = null;
    },
    current(dog: DogId) {
      return down.get(dog)?.stroke ?? null;
    },
    /** Only active play advances nowMs. */
    pet({ dog, phase, strokeSpeed }: Pet, nowMs: number): ContactEnd | null {
      const contact = down.get(dog);
      if (phase === 'start') {
        if (contact) {
          // Without a source, even the last remaining hand has no reliable speed.
          contact.count++;
          if (contact.stroke) contact.stroke = { kind: 'overlap' };
        } else {
          const stroke = closeUp ? null : { kind: 'single' as const, sinceMs: nowMs, strokeSpeed };
          down.set(dog, { count: 1, stroke });
        }
        return null;
      }
      if (!contact) return null;
      const { stroke } = contact;
      if (phase === 'move') {
        if (stroke?.kind === 'single') contact.stroke = { ...stroke, strokeSpeed };
        return null;
      }
      contact.count--;
      if (contact.count > 0) return null;
      down.delete(dog);
      if (!stroke) return null;
      if (stroke.kind === 'overlap') return { dog, kind: stroke.kind };
      return { dog, kind: stroke.kind, heldMs: nowMs - stroke.sinceMs };
    },
  };
}
