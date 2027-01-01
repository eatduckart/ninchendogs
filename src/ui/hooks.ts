import { useEffect, useRef, useState } from 'preact/hooks';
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

/** A step back this page asked for itself is on its way. What opens meanwhile waits for it here. */
let stepBack: { next: (() => void) | null } | null = null;

/**
 * While `open`, the browser's own way back (a phone's back gesture or button, a mouse's back key) calls
 * `onBack` instead of leaving the page. Closing by any other way takes the extra history step away again.
 */
export function useBackGesture(win: Window, open: boolean, onBack: () => void): void {
  const back = useRef(onBack);
  back.current = onBack;
  useEffect(() => {
    if (!open) return;
    const { history } = win;
    let here = false;
    const stepped = () => {
      here = false;
      back.current();
    };
    const start = () => {
      history.pushState({ ...history.state, ndLayer: true }, '');
      here = true;
      win.addEventListener('popstate', stepped);
    };
    if (stepBack) stepBack.next = start;
    else start();
    return () => {
      win.removeEventListener('popstate', stepped);
      if (stepBack?.next === start) stepBack.next = null;
      if (!here) return;
      const own = stepBack = { next: null as (() => void) | null };
      win.addEventListener('popstate', () => {
        stepBack = null;
        own.next?.();
      }, { once: true });
      history.back();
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
