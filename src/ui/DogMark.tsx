/**
 * A dog's identity mark (gate G6) on a small plate. The art is shown as drawn: never recoloured,
 * cropped, clipped or filtered. The plate is the same cool, muted ground for every dog, so a
 * white coat still stands apart from the cream paper (docs/DESIGN.md, section 2). The mark is
 * decorative because the dog's name is always written beside it. A pack without a mark yet, or
 * a mark that cannot be shown, leaves no trace: never an empty frame or a placeholder shape.
 * Where dogs are listed side by side (a MarkGroup), a mark that cannot be shown takes the others
 * with it, so one dog is never shown with its portrait beside another without.
 */
import { createContext, type ComponentChildren } from 'preact';
import { useContext, useMemo, useState } from 'preact/hooks';

interface MarkGroupState {
  readonly hidden: boolean;
  readonly hide: () => void;
}

const MarkGroupContext = createContext<MarkGroupState | null>(null);

/** Marks shown side by side: if any one cannot be shown, none of them is. */
export function MarkGroup({ children }: { readonly children: ComponentChildren }) {
  const [hidden, setHidden] = useState(false);
  const value = useMemo<MarkGroupState>(() => ({ hidden, hide: () => setHidden(true) }), [hidden]);
  return <MarkGroupContext.Provider value={value}>{children}</MarkGroupContext.Provider>;
}

export function DogMark({ src, size }: {
  readonly src: string | null;
  /** 'large' in a dog's card, 'small' beside a name in Settings. */
  readonly size: 'large' | 'small';
}) {
  const [unavailable, setUnavailable] = useState<string | null>(null);
  const group = useContext(MarkGroupContext);
  if (!src || unavailable === src || group?.hidden) return null;
  return (
    <span class="nd-mark" data-size={size} aria-hidden="true">
      <img
        src={src}
        alt=""
        decoding="async"
        draggable={false}
        onError={() => {
          setUnavailable(src);
          group?.hide();
        }}
      />
    </span>
  );
}
