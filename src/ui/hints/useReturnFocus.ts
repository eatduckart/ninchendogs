import type { RefObject } from 'preact';
import { useLayoutEffect } from 'preact/hooks';

/** A card only hands focus back when it held focus as it closed. */
export function useReturnFocus(card: RefObject<HTMLElement>, to: RefObject<HTMLElement> | undefined): void {
  useLayoutEffect(() => {
    const el = card.current;
    return () => {
      if (el?.contains(el.ownerDocument.activeElement)) to?.current?.focus();
    };
  }, [card, to]);
}
