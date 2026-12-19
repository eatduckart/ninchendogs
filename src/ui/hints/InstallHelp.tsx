import { Share, SquarePlus } from 'lucide-preact';
import type { RefObject } from 'preact';
import { useId, useRef } from 'preact/hooks';
import { en as s } from '../../strings/en';
import { useReturnFocus } from './useReturnFocus';

/** The same two steps on the home and in Settings. */
export function InstallSteps() {
  return (
    <>
      <ol class="nd-card-steps">
        <li><Share aria-hidden="true" /> {s.installHelp.share}</li>
        <li><SquarePlus aria-hidden="true" /> {s.installHelp.add}</li>
      </ol>
      <p class="nd-helper">{s.installHelp.body}</p>
    </>
  );
}

/**
 * A one-time card for iPhone Safari outside the installed app: Safari has no install prompt,
 * so the two taps are shown with the same pictures Safari uses.
 */
export function InstallHelp({ onDismiss, returnFocus }: {
  readonly onDismiss: () => void;
  readonly returnFocus: RefObject<HTMLElement>;
}) {
  const card = useRef<HTMLElement>(null);
  useReturnFocus(card, returnFocus);
  const titleId = useId();
  return (
    <section
      ref={card}
      class="nd-card"
      aria-labelledby={titleId}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        onDismiss();
      }}
    >
      <h2 id={titleId} class="nd-subtitle">{s.installHelp.title}</h2>
      <InstallSteps />
      <button type="button" class="nd-button" data-variant="outline" onClick={onDismiss}>
        {s.installHelp.dismiss}
      </button>
    </section>
  );
}
