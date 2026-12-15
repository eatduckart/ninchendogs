/**
 * The unobtrusive caption above the Care button. It is a visual echo only: the same line reaches
 * screen readers through the live region, so it is hidden from them here to avoid a repeat.
 */
export function CaptionLine({ text }: { readonly text: string | null }) {
  return (
    <p class="nd-caption" aria-hidden="true">
      {text && <span key={text}>{text}</span>}
    </p>
  );
}
