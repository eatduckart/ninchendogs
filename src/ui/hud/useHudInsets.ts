import { useLayoutEffect, useRef } from 'preact/hooks';
import type { HudInsets } from '../../game/hudInsets';
import type { GameActions } from '../types';

/** Measure only the edges of the overlay. The stage and #app share the same viewport. */
export function useHudInsets(actions: GameActions, careOpen: boolean, tossing: boolean) {
  const trayHeight = useRef(0);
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
    // A quick choice can close the picker while the camera is still widening. A notice
    // should only return if it also fits with Care open again during the throw.
    const watchNotice = careOpen || tossing;
    if (!watchNotice) trayHeight.current = 0;
    let last: HudInsets | undefined;
    let notice: Element | null = null;
    let frame = 0;
    const measure = () => {
      const current = watchNotice ? column.querySelector('.nd-update') : null;
      if (current !== notice) {
        cancelAnimationFrame(frame);
        if (notice) {
          observer?.unobserve(notice);
          notice.removeAttribute('data-care-deferred');
        }
        notice = current;
        if (notice) observer?.observe(notice);
      }
      const viewport = app.getBoundingClientRect();
      if (!viewport.height) return;
      // The caption reserves one line even while quiet. Keep that space so a short line
      // can appear without moving the view. Both distances include the safe-area padding.
      const lowerEdge = Math.min(caption.getBoundingClientRect().top, care.getBoundingClientRect().top);
      const topPx = Math.ceil(bar.getBoundingClientRect().bottom - viewport.top);
      const bottomPx = Math.ceil(viewport.bottom - lowerEdge);
      if (careOpen) trayHeight.current = Math.max(trayHeight.current, bottomPx);
      // Leave about a third of a phone screen for the scene. Keep the notice mounted,
      // focusable and announced. Its full height still counts when deciding if it fits.
      if (notice) {
        const gap = parseFloat(getComputedStyle(column).rowGap) || 0;
        const deferred = notice.hasAttribute('data-care-deferred');
        const tucked = deferred && !notice.matches(':focus-within');
        const extra = tucked ? notice.getBoundingClientRect().height + gap : 0;
        const needed = tossing ? Math.max(trayHeight.current, bottomPx) : bottomPx;
        const room = viewport.height - topPx - needed - extra;
        const next = room < Math.min(320, viewport.height * 0.4);
        cancelAnimationFrame(frame);
        if (next !== deferred) {
          // Change layout outside the observer callback to avoid repeated resizes in one frame.
          frame = requestAnimationFrame(() => {
            notice?.toggleAttribute('data-care-deferred', next);
            measure();
          });
          return;
        }
      }
      if (last?.topPx === topPx && last.bottomPx === bottomPx) return;
      last = { topPx, bottomPx };
      actions.setHudInsets?.(last);
    };
    // A notice above the HUD may move the top bar without resizing the bar itself.
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    for (const element of [root, bar, caption, care]) observer?.observe(element);
    // A replacement can have the same height. Watch just the column's direct children
    // so the new notice keeps reporting size changes even while out of the layout.
    const children = watchNotice ? new MutationObserver(measure) : null;
    children?.observe(column, { childList: true });
    measure();
    window.addEventListener('resize', measure);
    window.visualViewport?.addEventListener('resize', measure);
    return () => {
      cancelAnimationFrame(frame);
      children?.disconnect();
      observer?.disconnect();
      notice?.removeAttribute('data-care-deferred');
      window.removeEventListener('resize', measure);
      window.visualViewport?.removeEventListener('resize', measure);
    };
  }, [actions, careOpen, tossing]);
  return overlay;
}
