/**
 * The tosses the player asks for, on their way to the sim (gate G2 'home.tossView'). A toss is judged
 * in the view the player has (sim TossCamera) and the camera holds that view while the toy flies, so
 * a toss normally waits for the camera to stand still:
 * - 'widen': the camera eases out to the whole floor while the player chooses a toy, and a toss waits
 *   until it stands there; should it still be on its way after TOSS_VIEW_WAIT_MS, it comes to rest
 *   where it is instead.
 * - 'stay': the camera follows the dogs while the player chooses, and a toss waits only for it to come
 *   to rest where it is (at once when it already stands still).
 * Either way, past TOSS_STILL_WAIT_MS more the toss can go even in a moving view. A released
 * drag still needs a usable view and waits for it without a time limit. If the view is moving
 * when the toss goes, the hold brings it calmly to rest. The shell and tests share this pure queue.
 */
import type { TossViewAsk } from '../engine/types';
import type { ToyId } from '../game/ids';
import type { World } from '../sim/types';

/**
 * 'widen': the longest a toss waits for the camera to stand in its wider view. It widens at its calm
 * pace while the player chooses a toy, and from the nearest framing gets there within about 4 s; this
 * only covers a camera that cannot (a screen resized all the while).
 */
export const TOSS_VIEW_WAIT_MS = 5000;
/** The longest a toss then waits for the camera to come to rest where it is (braking calmly takes under a second). */
export const TOSS_STILL_WAIT_MS = 2000;

export type TossViewOption = 'widen' | 'stay';

export interface TossQueue<T> {
  /** The player asked for a toss at `now` (ms of active play). */
  ask(toss: T, now: number): void;
  /** The player opened (true) or put away (false) the toy picker. */
  choosing(open: boolean): void;
  /** A choice waiting for the camera or handed over for the next sim step. */
  pending(toy: ToyId): boolean;
  /** The request at the front for this toy, including the interval before its first step. */
  first(toy: ToyId): T | undefined;
  /** A dog picked it up while it waited. Setting it down later never revives an earlier choice. */
  pickedUp(toy: ToyId): void;
  /** Oldest first, one per free toy. An earlier flight or request keeps that toy's place. */
  due(now: number, ready: boolean, toys?: World['toys'], canSend?: (toss: T) => boolean): T[];
  /** A sim step has taken every toss handed over. */
  stepped(): void;
  /** What to ask of the camera for this draw. Call only on frames actually drawn. */
  cameraAsk(now: number, aiming?: boolean): TossViewAsk;
  /** A new home: nothing waits. */
  clear(): void;
}

export function createTossQueue<T extends { readonly toy: ToyId }>(option: TossViewOption): TossQueue<T> {
  let waiting: { readonly toss: T; readonly since: number; viewDue?: boolean }[] = [];
  let picking = false;
  /** Handed to the sim and not yet stepped: the camera keeps the view the tosses are judged in. */
  const sent = new Map<ToyId, T>();
  const first = (toy: ToyId) => sent.get(toy) ?? waiting.find(w => w.toss.toy === toy)?.toss;
  let sentAsk: TossViewAsk | null = null;
  /** The last ask drawn by the camera (what `ready` reports on). */
  let lastAsk: TossViewAsk = 'follow';
  /** What a toss waiting since `since` asks of the camera now. */
  const waitAsk = (since: number, now: number): TossViewAsk =>
    option === 'widen' && now - since < TOSS_VIEW_WAIT_MS ? 'widen' : 'still';
  const longest = option === 'widen' ? TOSS_VIEW_WAIT_MS + TOSS_STILL_WAIT_MS : TOSS_STILL_WAIT_MS;
  return {
    ask(toss, now) {
      waiting.push({ toss, since: now });
    },
    choosing(open) {
      picking = open;
    },
    first,
    pending: toy => first(toy) !== undefined,
    pickedUp(toy) {
      waiting = waiting.filter((w) => w.toss.toy !== toy);
      if (sent.delete(toy) && sent.size === 0) sentAsk = null;
    },
    due(now, ready, toys = {}, canSend) {
      if (!waiting.length) return [];
      const going: T[] = [];
      waiting = waiting.filter(request => {
        const { toss, since } = request;
        const state = toys[toss.toy];
        if (state?.heldBy) return false;
        if (sent.has(toss.toy) || state?.inFlight || state?.asked) return true;
        // Each choice gets its own wait. An older toy still in flight cannot shorten it.
        const wanted = waitAsk(since, now);
        const stands = ready && (wanted !== 'widen' || lastAsk === 'widen');
        if (!request.viewDue && !stands && now - since < longest) return true;
        if (canSend && first(toss.toy) !== toss) return true;
        // The camera wait has already finished. After a fold, use the first
        // usable view even if it is still moving toward its resting place.
        if (canSend && !canSend(toss)) {
          request.viewDue = true;
          return true;
        }
        sentAsk ??= wanted;
        sent.set(toss.toy, toss);
        going.push(toss);
        return false;
      });
      return going;
    },
    stepped() {
      sent.clear();
      sentAsk = null;
    },
    cameraAsk(now, aiming = false) {
      const choosing = picking || aiming;
      const front = waiting[0];
      // A drag waiting only for a usable view keeps its hold when alone. Let the picker
      // or the first request for another toy ask for its own view in the meantime.
      const next = front?.viewDue
        ? waiting.find(w => !w.viewDue && first(w.toss.toy) === w.toss)
        : front;
      const request = next ?? (choosing ? undefined : front);
      lastAsk = sentAsk ?? (request ? waitAsk(request.since, now) : option === 'widen' && choosing ? 'widen' : 'follow');
      return lastAsk;
    },
    clear() {
      waiting = [];
      sent.clear();
      sentAsk = null;
      lastAsk = 'follow';
    },
  };
}
