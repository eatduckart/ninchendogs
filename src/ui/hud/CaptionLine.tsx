/**
 * The unobtrusive caption above the Care button. It is a visual echo only: the same line reaches
 * screen readers through the live region, so it is hidden from them here to avoid a repeat.
 */
import { useLayoutEffect, useRef } from 'preact/hooks';

export function CaptionLine({ text, careOpen }: { readonly text: string | null; readonly careOpen: boolean }) {
  // Only a line already on screen moves up with Care. A new line always appears right away.
  const previous = useRef(text);
  const lifted = careOpen && !!text && previous.current === text;
  useLayoutEffect(() => {
    if (!careOpen) previous.current = text;
    else if (!lifted) previous.current = null;
  }, [careOpen, lifted, text]);
  return (
    <p class="nd-caption" aria-hidden="true" data-lifted={lifted || undefined}>
      {text && <span key={text}>{text}</span>}
    </p>
  );
}
