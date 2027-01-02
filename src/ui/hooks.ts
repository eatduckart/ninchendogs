import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { UiEnv } from './env';

/** Phones held sideways: a coarse pointer and a short screen. An unfolded Fold is never short. */
export const PHONE_LANDSCAPE_QUERY = '(orientation: landscape) and (pointer: coarse) and (max-height: 500px)';

export function useMediaQuery(query: string, matchMedia: UiEnv['matchMedia']): boolean {
  const [matches, setMatches] = useState(() => matchMedia?.(query).matches ?? false);
  useEffect(() => {
    const list = matchMedia?.(query);
    if (!list) return;
    const update = () => setMatches(list.matches);
    update();
    list.addEventListener('change', update);
    return () => list.removeEventListener('change', update);
  }, [query, matchMedia]);
  return matches;
}

export function usePageHidden(doc: Document): boolean {
  const [hidden, setHidden] = useState(doc.visibilityState === 'hidden');
  useEffect(() => {
    const update = () => setHidden(doc.visibilityState === 'hidden');
    doc.addEventListener('visibilitychange', update);
    return () => doc.removeEventListener('visibilitychange', update);
  }, [doc]);
  return hidden;
}

/** How long the extra history step waits after closing, for the player to come back. */
const KEEP_STEP_MS = 1500;
/** The step that is there already, or on its way out, shared by everything that opens. */
const extraStep = { tidy: undefined as number | undefined, leaving: false, next: null as (() => void) | null };
const keepStep = () => window.clearTimeout(extraStep.tidy);

/**
 * While `open`, the browser's own way back (a phone's back gesture or button, a mouse's back key) calls
 * `onBack` instead of leaving the page. Closing by any other way takes the extra history step away again
 * a moment later: taken away at once, a way back right after coming in again could leave the page. A page that
 * begins to load again within that moment (Refresh) keeps the step: taking it away would call the load off.
 */
export function useBackGesture(win: Window, open: boolean, onBack: () => void): void {
  const back = useRef(onBack);
  back.current = onBack;
  // In the very draw that opens it: a frame later, a way back in between would leave the page.
  useLayoutEffect(() => {
    if (!open) return;
    const { history } = win;
    let here = false;
    const stepped = () => {
      here = false;
      back.current();
    };
    const start = () => {
      keepStep();
      if (!history.state?.ndLayer) history.pushState({ ...history.state, ndLayer: true }, '');
      here = true;
      win.addEventListener('popstate', stepped, { once: true });
    };
    if (extraStep.leaving) extraStep.next = start;
    else start();
    return () => {
      win.removeEventListener('popstate', stepped);
      if (extraStep.next === start) extraStep.next = null;
      if (!here) return;
      win.addEventListener('beforeunload', keepStep, { once: true });
      extraStep.tidy = win.setTimeout(() => {
        win.removeEventListener('beforeunload', keepStep);
        if (!history.state?.ndLayer) return;
        extraStep.leaving = true;
        win.addEventListener('popstate', () => {
          extraStep.leaving = false;
          extraStep.next?.();
          extraStep.next = null;
        }, { once: true });
        history.back();
      }, KEEP_STEP_MS);
    };
  }, [win, open]);
}

/** Calls `onTouch` whenever a pointer goes down on the 3D stage (a canvas), not on the UI. */
export function useStageTouch(doc: Document, onTouch: () => void): void {
  useEffect(() => {
    const listener = (event: Event) => {
      if (event.target instanceof HTMLCanvasElement) onTouch();
    };
    doc.addEventListener('pointerdown', listener, { capture: true, passive: true });
    return () => doc.removeEventListener('pointerdown', listener, { capture: true });
  }, [doc, onTouch]);
}
