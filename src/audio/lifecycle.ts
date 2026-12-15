/**
 * The browser events GameAudio needs, in one place.
 *
 * Gestures: only events that grant user activation can start audio on iOS. pointerdown and
 * touchstart do not, and Escape never does, so none of those are used. Listening in the capture
 * phase means a tap anywhere counts, even on a control that stops propagation.
 */
import type { GameAudio } from './engine';

export const GESTURE_EVENTS = ['click', 'pointerup', 'touchend', 'keydown'] as const;

/** Wires gestures and page visibility to `audio`. Returns a function that removes every listener. */
export function bindAudioLifecycle(audio: GameAudio, win: Window = window): () => void {
  const doc = win.document;
  const onGesture = (event: Event): void => {
    if (!event.isTrusted) return;
    if (event.type === 'keydown' && (event as KeyboardEvent).key === 'Escape') return;
    audio.unlock();
  };
  const onVisibility = (): void => {
    if (doc.hidden) audio.suspend();
    else audio.resume();
  };
  const onPageHide = (): void => audio.suspend();
  const onPageShow = (): void => {
    if (!doc.hidden) audio.resume();
  };

  for (const type of GESTURE_EVENTS) win.addEventListener(type, onGesture, { capture: true, passive: true });
  doc.addEventListener('visibilitychange', onVisibility);
  win.addEventListener('pagehide', onPageHide);
  win.addEventListener('pageshow', onPageShow);

  return () => {
    for (const type of GESTURE_EVENTS) win.removeEventListener(type, onGesture, { capture: true });
    doc.removeEventListener('visibilitychange', onVisibility);
    win.removeEventListener('pagehide', onPageHide);
    win.removeEventListener('pageshow', onPageShow);
  };
}
