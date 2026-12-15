import { Share, SquarePlus } from 'lucide-preact';
import { useId } from 'preact/hooks';
import { en as s } from '../../strings/en';

/**
 * A one-time card for iPhone Safari outside the installed app: Safari has no install prompt,
 * so the two taps are shown with the same pictures Safari uses.
 */
export function InstallHelp({ onDismiss }: { readonly onDismiss: () => void }) {
  const titleId = useId();
  return (
    <section class="nd-card" aria-labelledby={titleId}>
      <h2 id={titleId} class="nd-subtitle">{s.installHelp.title}</h2>
      <ol class="nd-card-steps">
        <li><Share /> {s.installHelp.share}</li>
        <li><SquarePlus /> {s.installHelp.add}</li>
      </ol>
      <p class="nd-helper">{s.installHelp.body}</p>
      <button type="button" class="nd-button" data-variant="outline" onClick={onDismiss}>
        {s.installHelp.dismiss}
      </button>
    </section>
  );
}
