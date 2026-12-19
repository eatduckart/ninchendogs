/**
 * The unobtrusive caption above the Care button. It is a visual echo only: the same line reaches
 * screen readers through the live region, so it is hidden from them here to avoid a repeat.
 */
import { useLayoutEffect, useRef } from 'preact/hooks';

export function CaptionLine({ text, careOpen }: { readonly text: string | null; readonly careOpen: boolean }) {
  const line = useRef<HTMLSpanElement>(null);
  // Let the HUD measure a new line and the next draw make room before its
  // visual echo appears. The live region still receives it immediately.
  useLayoutEffect(() => {
    const span = line.current;
    if (!span) return;
    span.style.visibility = 'hidden';
    // ResizeObserver runs after animation callbacks. Allow a layout pass,
    // then a draw with the new measurement, even with motion turned down.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => { span.style.visibility = ''; });
    });
    return () => cancelAnimationFrame(frame);
  }, [text]);
  // Only a line already on screen moves up with Care.
  const previous = useRef(text);
  const lifted = careOpen && !!text && previous.current === text;
  useLayoutEffect(() => {
    if (!careOpen) previous.current = text;
    else if (!lifted) previous.current = null;
  }, [careOpen, lifted, text]);
  return (
    <p class="nd-caption" aria-hidden="true" data-lifted={lifted || undefined}>
      {text && <span key={text} ref={line}>{text}</span>}
    </p>
  );
}
