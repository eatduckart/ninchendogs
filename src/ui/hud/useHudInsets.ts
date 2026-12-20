import { useLayoutEffect, useRef } from 'preact/hooks';
import type { HudInsets } from '../../game/hudInsets';
import type { GameActions } from '../types';

/** Measure a closed tray only on a width change. Use the same grid, type and labels
 * as the open drawer. The copy takes no space, receives no focus and never paints. */
function heightAtWidth(care: Element, copy: HTMLElement, width: number): number {
  copy.removeAttribute('id');
  copy.inert = true;
  Object.assign(copy.style, { position: 'absolute', width: width + 'px', visibility: 'hidden', animation: 'none' });
  care.appendChild(copy);
  try {
    return copy.getBoundingClientRect().height;
  } finally {
    copy.remove();
  }
}

/** Measure only the edges of the overlay. The stage and #app share the same viewport. */
export function useHudInsets(actions: GameActions, careOpen: boolean, tossing: boolean, showOffer: boolean) {
  const overlay = useRef<HTMLDivElement>(null);
  const view = useRef({ careOpen, tossing });
  const update = useRef<(() => void) | null>(null);
  // Keep the same observers and notice through takeoff and landing. Removing the
  // deferral between effects can show a tall notice for one frame.
  useLayoutEffect(() => {
    view.current = { careOpen, tossing };
    update.current?.();
  }, [careOpen, tossing, showOffer]);
  useLayoutEffect(() => {
    const root = overlay.current;
    if (!root) return;
    const app = root.closest('#app');
    const column = root.parentElement;
    const bar = root.querySelector('.nd-topbar');
    const keys = root.querySelector('.nd-dog-keys');
    const caption = root.querySelector('.nd-caption');
    const care = root.querySelector('.nd-care-area');
    if (!app || !column || !bar || !caption || !care) return;

    // Keep the height of the open tray while the camera widens and the toy flies.
    let trayHeight = 0;
    let tray: { copy: HTMLElement; width: number; base: number } | undefined;
    let last: HudInsets | undefined;
    let notice: Element | null = null;
    let offer: Element | null = null;
    let frame: number | undefined;
    const cancelChange = () => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = undefined;
    };
    const measure = () => {
      const { careOpen, tossing } = view.current;
      const watchNotice = careOpen || tossing;
      if (!watchNotice) {
        trayHeight = 0;
        tray = undefined;
      }
      const current = watchNotice ? column.querySelector('.nd-update') : null;
      if (current !== notice) {
        cancelChange();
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
      const area = care.getBoundingClientRect();
      // Measure the stationary slot around the invitation, even while the card rises.
      // The slot can wrap as the text, status or screen size changes.
      const slot = root.querySelector('.nd-offer');
      if (slot !== offer) {
        if (offer) observer?.unobserve(offer);
        offer = slot;
        if (offer) observer?.observe(offer);
      }
      const lowerEdge = Math.min(caption.getBoundingClientRect().top, area.top, offer?.getBoundingClientRect().top ?? Infinity);
      // The Pet and Call row occupies one clipped pixel until a key has focus.
      const row = keys?.getBoundingClientRect();
      const edge = bar.getBoundingClientRect().bottom;
      const barBottom = (row && row.height > 1 ? Math.max(edge, row.bottom) : edge) - viewport.top;
      let topPx = Math.ceil(barBottom);
      const measured = Math.ceil(viewport.bottom - lowerEdge);
      // A cover screen can need two rows where the unfolded screen needed one.
      const drawer = care.querySelector<HTMLElement>('.nd-care-drawer:has(.nd-tray)');
      if (drawer && (!tray || tray.width !== area.width)) {
        const base = measured - drawer.getBoundingClientRect().height;
        tray = { copy: drawer.cloneNode(true) as HTMLElement, width: area.width, base };
        trayHeight = measured;
      } else if (tray && tray.width !== area.width && area.width > 0) {
        tray.width = area.width;
        trayHeight = Math.ceil(tray.base + heightAtWidth(care, tray.copy, area.width));
      }
      if (careOpen) trayHeight = Math.max(trayHeight, measured);
      // A fold during a throw needs the tray height even while the picker is closed.
      const bottomPx = tossing ? Math.max(trayHeight, measured) : measured;
      // Leave about a third of a phone screen for the scene. Keep the notice mounted,
      // focusable and announced. Its full height still counts when deciding if it fits.
      if (notice) {
        const gap = parseFloat(getComputedStyle(column).rowGap) || 0;
        const deferred = notice.hasAttribute('data-care-deferred');
        const focused = notice.contains(document.activeElement);
        const rect = notice.getBoundingClientRect();
        const space = rect.height + gap;
        const withNotice = barBottom + (deferred ? space : 0);
        const room = viewport.height - Math.ceil(withNotice) - bottomPx;
        // On focus the compact notice shares a row with Settings, so its
        // buttons can reach lower than the bar. Keep it compact until blur.
        const compact = deferred && focused;
        if (compact) topPx = Math.max(topPx, Math.ceil(rect.bottom - viewport.top));
        const next = compact || room < Math.min(320, viewport.height * 0.4);
        if (next !== deferred) {
          // Keep one change queued even if several observers report the same size.
          frame ??= requestAnimationFrame(() => {
            frame = undefined;
            notice?.toggleAttribute('data-care-deferred', next);
            measure();
          });
          // A fold may draw before that callback. Give it the new edges together now.
          // Focus keeps the notice visible. The callback measures again after layout.
          if (!focused) topPx = Math.ceil(withNotice - (next ? space : 0));
        } else cancelChange();
      }
      if (last?.topPx === topPx && last.bottomPx === bottomPx) return;
      last = { topPx, bottomPx };
      actions.setHudInsets?.(last);
    };
    // A notice above the HUD may move the top bar without resizing the bar itself.
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    for (const element of [root, bar, caption, care]) observer?.observe(element);
    if (keys) observer?.observe(keys);
    // A replacement can have the same height. Watch just the column's direct children
    // so the new notice keeps reporting size changes even while out of the layout.
    const children = new MutationObserver(measure);
    children.observe(column, { childList: true });
    update.current = () => {
      // An enlarged tray opens on two rows. The camera travels farther to clear it.
      caption.toggleAttribute('data-tall-tray', view.current.careOpen && care.getBoundingClientRect().height > 180);
      measure();
    };
    update.current();
    window.addEventListener('resize', measure);
    window.visualViewport?.addEventListener('resize', measure);
    return () => {
      cancelChange();
      update.current = null;
      children.disconnect();
      observer?.disconnect();
      notice?.removeAttribute('data-care-deferred');
      window.removeEventListener('resize', measure);
      window.visualViewport?.removeEventListener('resize', measure);
    };
  }, [actions]);
  return overlay;
}
