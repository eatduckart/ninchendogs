/**
 * The one music element. iOS ignores element volume and lets an element play without a tap
 * only after a tap has started it once, so there is exactly one element, started inside a
 * gesture and mixed through Web Audio gain. It loops; a new track fades through silence.
 */
import { glide } from './params';

export interface MusicDeck {
  /** From a trusted gesture: authorises the element for later starts and retries a start the browser held back. */
  unlock(): void;
  /** The track that should be heard, or null for quiet. A different track fades out, then the new one fades in. */
  setTrack(url: string | null): void;
  /** Page hidden: pause at once. The next setTrack fades back in. */
  stop(): void;
}

const FADE_IN_S = 2.5;
const SWAP_FADE_S = 2;
const QUIET_FADE_S = 0.8;

export function createMusicDeck(
  element: HTMLAudioElement,
  ctx: AudioContext,
  output: AudioNode,
  warn: (message: string, detail?: unknown) => void,
): MusicDeck {
  const fade = ctx.createGain();
  fade.gain.value = 0;
  ctx.createMediaElementSource(element).connect(fade).connect(output);
  element.loop = true;
  element.preload = 'auto';

  let wanted: string | null = null;
  let loaded: string | null = null;
  let failed = false;
  let retried = false;
  let playId = 0;
  let authorised = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  element.addEventListener('error', () => {
    if (loaded === null) return;
    failed = true;
    warn('Music could not load.', element.error);
  });

  const clearTimer = (): void => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };
  const after = (seconds: number, then: () => void): void => {
    clearTimer();
    timer = setTimeout(() => {
      timer = null;
      then();
    }, seconds * 1000);
  };

  function start(url: string): void {
    // From a pause or a new track, fade in from silence. Saying so explicitly matters after the
    // page was hidden: the context slept before it could render the drop to zero.
    const fromSilence = element.paused || url !== loaded || failed;
    if (url !== loaded || failed) {
      // Setting src is the only download, and it only ever happens after a gesture.
      element.src = url;
      loaded = url;
      failed = false;
    }
    glide(fade.gain, 1, ctx.currentTime, FADE_IN_S, fromSilence ? 0 : undefined);
    authorised = true;
    const id = ++playId;
    element.play().catch((error: unknown) => {
      // A response from a previous play must not mark the current track for another load.
      if (id !== playId) return;
      const name = error instanceof DOMException ? error.name : '';
      // AbortError: paused on purpose. NotAllowedError: waits for the next tap, see unlock().
      if (name === 'AbortError' || name === 'NotAllowedError') return;
      failed = true;
      warn('Music could not start.', error);
    });
  }

  return {
    unlock() {
      if (wanted !== null && timer === null) {
        // A media error can leave paused false. Give the track one fresh load on a
        // trusted gesture, keeping that chance while the browser reports it is offline.
        if (failed) {
          if (retried || element.ownerDocument?.defaultView?.navigator.onLine === false) return;
          retried = true;
        } else if (!element.paused) return;
        start(wanted);
      } else if (!authorised) {
        // A play() inside the gesture is what authorises the element on iOS; with no source
        // yet it downloads nothing, and the pause settles it straight away.
        authorised = true;
        element.play().catch(() => undefined);
        element.pause();
      }
    },
    setTrack(url) {
      if (url === wanted) return;
      wanted = url;
      retried = false;
      clearTimer();
      const now = ctx.currentTime;
      if (url === null) {
        glide(fade.gain, 0, now, QUIET_FADE_S);
        after(QUIET_FADE_S, () => element.pause());
      } else if (!element.paused && loaded !== url) {
        glide(fade.gain, 0, now, SWAP_FADE_S);
        after(SWAP_FADE_S, () => start(url));
      } else {
        start(url);
      }
    },
    stop() {
      clearTimer();
      wanted = null;
      element.pause();
      glide(fade.gain, 0, ctx.currentTime, 0);
    },
  };
}
