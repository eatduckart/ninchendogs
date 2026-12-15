import { ChevronLeft } from 'lucide-preact';
import { useEffect, useId, useRef } from 'preact/hooks';
import { en as s } from '../../strings/en';

export interface PickerOption<T extends string> {
  readonly id: T;
  readonly label: string;
}

/**
 * The choices for Food or Toy. They take the place of the Care drawer's four buttons, in one row
 * of the same height with Back first, so the drawer never grows taller and the floor in front of
 * the player (where a hopeful dog comes to sit) stays in view. Focus moves to the first choice when
 * it opens; Back or Escape hands control back to the four buttons (Escape closes only the picker,
 * not the drawer around it). The group is named for screen readers by its title.
 */
export function ChoicePicker<T extends string>({ id, testIdPrefix, title, options, onPick, onClose }: {
  readonly id: string;
  /** Each choice carries data-testid "<prefix>-<choice id>" (shared with the smoke test). */
  readonly testIdPrefix: string;
  readonly title: string;
  readonly options: readonly PickerOption<T>[];
  readonly onPick: (choice: T) => void;
  readonly onClose: () => void;
}) {
  const titleId = useId();
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => first.current?.focus(), []);
  return (
    <div
      id={id}
      class="nd-picker"
      role="group"
      aria-labelledby={titleId}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        onClose();
      }}
    >
      <p id={titleId} class="nd-sr-only">{title}</p>
      <button type="button" class="nd-care nd-picker-back" data-testid="care-back" aria-label={s.care.back} onClick={onClose}>
        <ChevronLeft aria-hidden="true" />
      </button>
      {options.map((option, index) => (
        <button
          key={option.id}
          ref={index === 0 ? first : undefined}
          type="button"
          class="nd-care"
          data-choice={option.id}
          data-testid={`${testIdPrefix}-${option.id}`}
          onClick={() => onPick(option.id)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
