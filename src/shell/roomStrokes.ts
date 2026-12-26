import type { DogId } from '../dogs/types';
import type { PetEnd } from '../input/gestures';
import type { Intent } from '../sim/types';

const SLOW_PX_S = 120;

type Pet = Extract<Intent, { kind: 'pet' }>;

/** A pet intent can end on cancellation. Only a separate lift signal can answer it. */
export function createRoomStrokes() {
  const down = new Map<DogId, { count: number; eligible: boolean; slowSinceMs: number | null }>();
  let closeUp = false;
  let paused = false;
  const lifts = new Map<DogId, { ms: number; step: number }>();

  function interrupt() {
    lifts.clear();
    // Count through the interruption so a late end cannot finish a new stroke.
    for (const contact of down.values()) contact.eligible = false;
  }

  return {
    changeHome() {
      closeUp = false;
      interrupt();
    },
    setPaused(value: boolean) {
      paused = value;
      if (paused) interrupt();
    },
    /** Wait for each lift's step. An earlier draw must keep the contact it still sees. */
    takeLifts(throughStep = 0): ReadonlyMap<DogId, number> | undefined {
      if (!lifts.size) return;
      let result: Map<DogId, number> | undefined;
      for (const [dog, lift] of lifts) {
        if (lift.step > throughStep) continue;
        (result ??= new Map()).set(dog, lift.ms);
        lifts.delete(dog);
      }
      return result;
    },
    setCloseUp(open: boolean) {
      closeUp = open;
      if (open) interrupt();
    },
    /** Only active play advances nowMs. A queued intent names the step that will receive it. */
    pet({ dog, phase, strokeSpeed }: Pet, nowMs: number, end?: PetEnd, step = 0): void {
      // Any later contact supersedes an undrawn lift on this dog.
      lifts.delete(dog);
      const slow = strokeSpeed >= 0 && strokeSpeed <= SLOW_PX_S;
      const contact = down.get(dog);
      if (phase === 'start') {
        if (contact) {
          // Without a source, even the last remaining hand has no reliable speed.
          contact.count++;
          contact.eligible = false;
        } else {
          down.set(dog, { count: 1, eligible: !closeUp && !paused, slowSinceMs: slow ? nowMs : null });
        }
        return;
      }
      if (!contact) return;
      if (phase === 'move') {
        contact.slowSinceMs = slow ? contact.slowSinceMs ?? nowMs : null;
        return;
      }
      contact.count--;
      if (contact.count > 0) return;
      down.delete(dog);
      if (contact.eligible && end === 'lift' && slow && contact.slowSinceMs !== null) {
        const ms = nowMs - contact.slowSinceMs;
        if (ms > 0 && Number.isFinite(ms)) lifts.set(dog, { ms, step });
      }
    },
  };
}
