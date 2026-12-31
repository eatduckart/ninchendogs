/**
 * The tosses the player asks for, on their way to the sim (gate G2 'home.tossView'). The camera keeps
 * its ordinary follow view while a toy is chosen or dragged, and never eases out for a toss. Once a
 * toss is asked for it comes to rest where it is, and holds that view while the toy flies.
 * - A released drag goes with the next sim step, judged in the view the player let go in. It waits only
 *   for a view it can be judged in (a fold or a resize can leave none for a moment), without a time limit.
 * - A toss from the Toy button waits for the camera to come to rest: its toy often hops from where it
 *   lies in view, so the floor under it stays still. That is at once when the camera already rests, a
 *   moment while it brakes, and TOSS_STILL_WAIT_MS at most.
 * Either way a toy still on its way somewhere comes to rest first, and one a dog has taken stays with
 * that dog. The shell and tests share this pure queue.
 */
import type { TossViewAsk } from '../engine/types';
import type { ToyId } from '../game/ids';
import type { Vec2, World } from '../sim/types';

/** The longest a button toss waits for the camera to come to rest where it is (braking calmly takes under a second). */
export const TOSS_STILL_WAIT_MS = 2000;

export interface TossQueue<T> {
  /** The player asked for a toss at `now` (ms of active play). */
  ask(toss: T, now: number): void;
  /** A choice waiting its turn or handed over for the next sim step. */
  pending(toy: ToyId): boolean;
  /** The request at the front for this toy, including the interval before its first step. */
  first(toy: ToyId): T | undefined;
  /** A dog picked it up while it waited. Setting it down later never revives an earlier choice. */
  pickedUp(toy: ToyId): void;
  /**
   * Oldest first, one per free toy. An earlier flight or request keeps that toy's place. `resting`:
   * the last frame drawn stands still. `usable`: a toss can be judged in the view (sim usableCamera).
   */
  due(now: number, resting: boolean, toys?: World['toys'], usable?: () => boolean): T[];
  /** A sim step has taken every toss handed over. */
  stepped(): void;
  /** What to ask of the camera for this draw: to rest while a toss is on its way, never to ease out. */
  cameraAsk(): Exclude<TossViewAsk, 'widen'>;
  /** A new home: nothing waits. */
  clear(): void;
}

export function createTossQueue<T extends { readonly toy: ToyId; readonly aim?: Vec2 }>(): TossQueue<T> {
  let waiting: { readonly toss: T; readonly since: number }[] = [];
  /** Handed to the sim and not yet stepped: the camera keeps the view the tosses are judged in. */
  const sent = new Map<ToyId, T>();
  const first = (toy: ToyId) => sent.get(toy) ?? waiting.find(w => w.toss.toy === toy)?.toss;
  return {
    ask(toss, now) {
      waiting.push({ toss, since: now });
    },
    first,
    pending: toy => first(toy) !== undefined,
    pickedUp(toy) {
      waiting = waiting.filter((w) => w.toss.toy !== toy);
      sent.delete(toy);
    },
    due(now, resting, toys = {}, usable = () => true) {
      const going: T[] = [];
      waiting = waiting.filter(({ toss, since }) => {
        const state = toys[toss.toy];
        if (state?.heldBy) return false;
        if (first(toss.toy) !== toss || state?.inFlight || state?.asked) return true;
        // Each choice gets its own wait. An older toy still in flight cannot shorten it.
        const goes = toss.aim ? usable() : resting || now - since >= TOSS_STILL_WAIT_MS;
        if (!goes) return true;
        sent.set(toss.toy, toss);
        going.push(toss);
        return false;
      });
      return going;
    },
    stepped() {
      sent.clear();
    },
    cameraAsk: () => (waiting.length > 0 || sent.size > 0 ? 'still' : 'follow'),
    clear() {
      waiting = [];
      sent.clear();
    },
  };
}
