/**
 * A dog's identity mark (gate G6) on a small plate. The art is shown as drawn: never recoloured,
 * cropped, clipped or filtered. The plate is the same cool, muted ground for every dog, so a
 * white coat still stands apart from the cream paper (docs/DESIGN.md, section 2). The mark is
 * decorative because the dog's name is always written beside it. A pack without a mark yet, or
 * a mark that cannot be shown, leaves no trace: never an empty frame or a placeholder shape.
 */
import { useState } from 'preact/hooks';

export function DogMark({ src, size }: {
  readonly src: string | null;
  /** 'large' in a dog's card, 'small' beside a name in Settings. */
  readonly size: 'large' | 'small';
}) {
  const [unavailable, setUnavailable] = useState<string | null>(null);
  if (!src || unavailable === src) return null;
  return (
    <span class="nd-mark" data-size={size} aria-hidden="true">
      <img src={src} alt="" decoding="async" draggable={false} onError={() => setUnavailable(src)} />
    </span>
  );
}
