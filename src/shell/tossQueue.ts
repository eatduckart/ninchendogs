/**
 * The tosses the player asks for, on their way to the sim (gate G2 'home.tossView'). A toss is judged
 * in the view the player has (sim TossCamera) and the camera holds that view while the toy flies, so
 * a toss goes only once the camera stands still:
 * - 'widen': the camera eases out to the whole floor while the player chooses a toy, and a toss waits
 *   until it stands there; should it still be on its way after TOSS_VIEW_WAIT_MS, it comes to rest
 *   where it is instead.
 * - 'stay': the camera follows the dogs while the player chooses, and a toss waits only for it to come
 *   to rest where it is (at once when it already stands still).
 * Either way, past TOSS_STILL_WAIT_MS more the toss goes as things are (the hold then brings the
 * camera to rest calmly). Pure, so the shell and the tests share it.
 */
import type { TossViewAsk } from '../engine/types';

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
  /** The player asked for a toss at `now` (ms). */
  ask(toss: T, now: number): void;
  /** The player opened (true) or put away (false) the toy picker. */
  choosing(open: boolean): void;
  /**
   * The tosses to hand to the sim now, oldest first: all of them once the camera stands still as the
   * oldest needs (`ready` is GameView.tossViewReady: still as last asked, and the wider view counts
   * only when it was asked for), or once the oldest has waited its longest.
   */
  due(now: number, ready: boolean): T[];
  /** A sim step has taken every toss handed over. */
  stepped(): void;
  /** What to ask of the camera for the frame now. */
  cameraAsk(now: number): TossViewAsk;
  /** A new home: nothing waits. */
  clear(): void;
}

export function createTossQueue<T>(option: TossViewOption): TossQueue<T> {
  let waiting: { readonly toss: T; readonly since: number }[] = [];
  let picking = false;
  /** Handed to the sim and not yet stepped: the camera keeps the view the tosses are judged in. */
  let sentAsk: TossViewAsk | null = null;
  /** The last ask given to the camera (what `ready` reports on). */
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
    due(now, ready) {
      const oldest = waiting[0];
      if (!oldest) return [];
      const wanted = waitAsk(oldest.since, now);
      // Standing still anywhere serves a toss that waits for the camera to rest; the wider view, only itself.
      const stands = ready && (wanted !== 'widen' || lastAsk === 'widen');
      if (!stands && now - oldest.since < longest) return [];
      sentAsk = wanted;
      const going = waiting.map((w) => w.toss);
      waiting = [];
      return going;
    },
    stepped() {
      sentAsk = null;
    },
    cameraAsk(now) {
      const oldest = waiting[0];
      lastAsk = sentAsk ?? (oldest ? waitAsk(oldest.since, now) : option === 'widen' && picking ? 'widen' : 'follow');
      return lastAsk;
    },
    clear() {
      waiting = [];
      sentAsk = null;
      lastAsk = 'follow';
    },
  };
}
