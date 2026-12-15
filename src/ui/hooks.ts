import { useEffect, useState } from 'preact/hooks';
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
