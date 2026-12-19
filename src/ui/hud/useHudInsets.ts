import { useLayoutEffect, useRef } from 'preact/hooks';
import type { HudInsets } from '../../game/hudInsets';
import type { GameActions } from '../types';

/** Measure only the edges of the overlay. The stage and #app share the same viewport. */
export function useHudInsets(actions: GameActions, careOpen: boolean) {
  const overlay = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = overlay.current;
    if (!root) return;
    const app = root.closest('#app');
    const column = root.parentElement;
    const bar = root.querySelector('.nd-topbar');
    const caption = root.querySelector('.nd-caption');
    const care = root.querySelector('.nd-care-area');
    if (!app || !column || !bar || !caption || !care) return;

    // An enlarged tray opens on two rows. The camera travels farther to clear it.
    caption.toggleAttribute('data-tall-tray', careOpen && care.getBoundingClientRect().height > 180);
    let last: HudInsets | undefined;
    let deferred: Element | null = null;
    let frame = 0;
    const measure = () => {
      const viewport = app.getBoundingClientRect();
      if (!viewport.height) return;
      // The caption reserves one line even while quiet. Keep that space so a short line
      // can appear without moving the view. Both distances include the safe-area padding.
      const lowerEdge = Math.min(caption.getBoundingClientRect().top, care.getBoundingClientRect().top);
      const topPx = Math.ceil(bar.getBoundingClientRect().bottom - viewport.top);
      const bottomPx = Math.ceil(viewport.bottom - lowerEdge);
      // Leave about a third of a phone screen for the scene. Keep the notice mounted,
      // focusable and announced. Its full height still counts when deciding if it fits.
      const notice = careOpen ? column.querySelector('.nd-update') : null;
      if (notice) {
        const gap = parseFloat(getComputedStyle(column).rowGap) || 0;
        const tucked = deferred === notice && !notice.matches(':focus-within');
        const extra = tucked ? notice.getBoundingClientRect().height + gap : 0;
        const room = viewport.height - topPx - bottomPx - extra;
        const next = room < Math.min(320, viewport.height * 0.4) ? notice : null;
        cancelAnimationFrame(frame);
        if (next !== deferred) {
          // Change layout outside the observer callback to avoid repeated resizes in one frame.
          frame = requestAnimationFrame(() => {
            deferred?.removeAttribute('data-care-deferred');
            deferred = next;
            deferred?.setAttribute('data-care-deferred', '');
            measure();
          });
          return;
        }
      }
      if (last?.topPx === topPx && last.bottomPx === bottomPx) return;
      last = { topPx, bottomPx };
      actions.setHudInsets?.(last);
    };
    measure();
    // A notice above the HUD may move the top bar without resizing the bar itself.
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    for (const element of [root, bar, caption, care]) observer?.observe(element);
    const notice = careOpen && column.querySelector('.nd-update');
    if (notice) observer?.observe(notice);
    window.addEventListener('resize', measure);
    window.visualViewport?.addEventListener('resize', measure);
    return () => {
      cancelAnimationFrame(frame);
      deferred?.removeAttribute('data-care-deferred');
      observer?.disconnect();
      window.removeEventListener('resize', measure);
      window.visualViewport?.removeEventListener('resize', measure);
    };
  }, [actions, careOpen]);
  return overlay;
}
