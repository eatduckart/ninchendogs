import { useLayoutEffect, useRef } from 'preact/hooks';

const isPressKey = (key: string) => key === 'Enter' || key === ' ';

/**
 * Every choice in the shop needs its own press, made in the visit on screen. While the sheet is
 * open this sets aside:
 * - the rest of a tap or key press that began in an earlier visit;
 * - the rest of a tap whose button has since been removed, since the browser can send it to another row;
 * - the repeats of a held key, including after the sheet closes and focus returns to the home.
 */
export function usePressGuard(visit: number): void {
  const latest = useRef(visit);
  latest.current = visit;
  useLayoutEffect(() => {
    const listeners = new AbortController();
    let press: { readonly visit: number; readonly button: Element | null; readonly key: string | null } | null = null;
    let closed = false;
    const settle = () => {
      press = null;
      if (closed) listeners.abort();
    };
    const outdated = () => !closed && !!press &&
      (press.visit !== latest.current || (!!press.button && !press.button.isConnected));
    const setAside = (event: Event) => {
      event.preventDefault();
      event.stopPropagation();
    };
    const on = <K extends keyof DocumentEventMap>(type: K, run: (event: DocumentEventMap[K]) => void) =>
      document.addEventListener(type, run, { capture: true, signal: listeners.signal });

    on('pointerdown', (event) => {
      settle();
      press = { visit: latest.current, button: event.target instanceof Element ? event.target.closest('button') : null, key: null };
    });
    on('pointercancel', settle);
    // Keep focus where the sheet has just settled it.
    on('mousedown', (event) => {
      if (press?.key === null && outdated()) event.preventDefault();
    });
    on('click', (event) => {
      // Assistive technology can click with no press of its own.
      if (press?.key === null && !event.detail) return;
      if (outdated()) setAside(event);
      if (press?.key === null) settle();
    });
    on('keydown', (event) => {
      if (!isPressKey(event.key)) return;
      if (event.repeat) return setAside(event);
      settle();
      press = { visit: latest.current, button: null, key: event.key };
    });
    on('keyup', (event) => {
      if (press?.key !== event.key) return;
      // Space presses its button on the way up.
      if (outdated()) setAside(event);
      settle();
    });
    return () => {
      closed = true;
      // Wait for a held key to come up. Its repeats would reach the button behind the sheet.
      if (!press?.key) listeners.abort();
    };
  }, []);
}
