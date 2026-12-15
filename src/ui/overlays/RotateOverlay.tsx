/**
 * The gentle rotate-back note for phones held sideways. It is a modal dialog so it covers
 * everything, an open settings sheet included, and it cannot be dismissed while sideways:
 * turning the phone upright removes it.
 */
import { RotateCcw, Smartphone } from 'lucide-preact';
import { useId, useRef } from 'preact/hooks';
import { en as s } from '../../strings/en';
import { useModal } from '../sheet/useModal';

export function RotateOverlay() {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useModal(dialog);
  return (
    <dialog
      ref={dialog}
      class="nd-rotate"
      data-testid="rotate-overlay"
      aria-labelledby={titleId}
      onCancel={(event) => event.preventDefault()}
    >
      <div class="nd-rotate-icons" aria-hidden="true">
        <Smartphone />
        <RotateCcw />
      </div>
      <h2 id={titleId} class="nd-title">{s.rotate.title}</h2>
      <p>{s.rotate.body}</p>
    </dialog>
  );
}
