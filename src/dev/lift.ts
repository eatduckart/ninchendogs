/**
 * Keeps the Dev button, and the panel that opens above it, clear of the game's own
 * controls. Its corner (bottom-left, inside the safe area) usually holds the first care
 * button, and a dev tool must never sit on top of the game it is checking.
 */
import type { RefObject } from 'preact';
import { useEffect } from 'preact/hooks';
import { liftClear, scanTapTargets } from './tapTargets';

const GAP_PX = 8;

/** Writes the needed lift to the dev root as --dev-lift; dev.css positions both from it. */
export function useLiftClear(button: RefObject<HTMLElement>): void {
  useEffect(() => {
    let lift = 0;
    const measure = (): void => {
      const el = button.current;
      const root = el?.closest<HTMLElement>('.dev-root');
      if (!el || !root) return;
      const r = el.getBoundingClientRect();
      const unlifted = { x: r.left, y: r.top + lift, width: r.width, height: r.height };
      // A modal sheet already sits above everything, so its buttons are no reason to move.
      const isOurs = (c: Element): boolean => root.contains(c) || c.closest('dialog[open]') !== null;
      const blockers = scanTapTargets(document, { width: window.innerWidth, height: window.innerHeight }, isOurs);
      const next = Math.round(liftClear(unlifted, blockers, GAP_PX, window.innerHeight / 2));
      if (next === lift) return;
      lift = next;
      root.style.setProperty('--dev-lift', `${lift}px`);
    };
    measure();
    // Once a second as well, because the HUD can change (a picker opening) without a resize.
    const id = setInterval(measure, 1000);
    window.addEventListener('resize', measure);
    return () => {
      clearInterval(id);
      window.removeEventListener('resize', measure);
    };
  }, [button]);
}
