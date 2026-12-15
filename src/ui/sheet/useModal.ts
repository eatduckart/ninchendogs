import type { RefObject } from 'preact';
import { useLayoutEffect } from 'preact/hooks';

/**
 * Shows a <dialog> as modal for as long as its component is mounted. The browser then keeps
 * focus inside it and makes the rest of the page inert. On unmount it closes the dialog and
 * hands focus back to `returnFocus`, if given.
 */
export function useModal(dialog: RefObject<HTMLDialogElement>, returnFocus?: RefObject<HTMLElement>): void {
  useLayoutEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (!el.open) el.showModal();
    return () => {
      if (el.open) el.close();
      returnFocus?.current?.focus();
    };
  }, [dialog, returnFocus]);
}
