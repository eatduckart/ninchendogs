import { X } from 'lucide-preact';
import type { ComponentChildren, RefObject } from 'preact';
import { useId, useRef } from 'preact/hooks';
import { useUi } from '../context';
import { useModal } from './useModal';

/**
 * A bottom sheet built on a modal <dialog>: a grab bar, a title, a close button and a
 * scrolling body. Escape, the close button and a tap on the scrim all close it.
 */
export function BottomSheet({ title, closeLabel, onClose, returnFocus, children }: {
  readonly title: string;
  readonly closeLabel: string;
  readonly onClose: () => void;
  readonly returnFocus?: RefObject<HTMLElement>;
  readonly children: ComponentChildren;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { sheetLive } = useUi();
  const titleId = useId();
  useModal(dialog, returnFocus);
  return (
    <dialog
      ref={dialog}
      class="nd-sheet"
      aria-labelledby={titleId}
      onCancel={(event) => {
        // The sheet's own state closes it, so the dialog never closes behind the UI's back.
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div class="nd-sheet-inner">
        <div class="nd-sheet-grab" aria-hidden="true" />
        <div class="nd-sheet-head">
          <h2 id={titleId} class="nd-title">{title}</h2>
          <button type="button" class="nd-icon-button" data-variant="plain" aria-label={closeLabel} onClick={onClose}>
            <X />
          </button>
        </div>
        <div class="nd-sheet-body">{children}</div>
      </div>
      <div ref={sheetLive} class="nd-sr-only" role="status" data-testid="sheet-live" />
    </dialog>
  );
}
