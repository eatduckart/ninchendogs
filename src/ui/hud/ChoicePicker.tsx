import { X } from 'lucide-preact';
import { useEffect, useId, useRef } from 'preact/hooks';
import { en as s } from '../../strings/en';

export interface PickerOption<T extends string> {
  readonly id: T;
  readonly label: string;
}

/**
 * A small panel of large labelled choices that opens above the care tray. Focus moves to the
 * first choice when it opens; Escape or the close button hands control back to the tray.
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
        if (event.key === 'Escape') onClose();
      }}
    >
      <div class="nd-picker-head">
        <p id={titleId} class="nd-picker-title">{title}</p>
        <button type="button" class="nd-icon-button" data-variant="plain" aria-label={s.care.close} onClick={onClose}>
          <X />
        </button>
      </div>
      <div class="nd-picker-options">
        {options.map((option, index) => (
          <button
            key={option.id}
            ref={index === 0 ? first : undefined}
            type="button"
            class="nd-button"
            data-variant="outline"
            data-choice={option.id}
            data-testid={`${testIdPrefix}-${option.id}`}
            onClick={() => onPick(option.id)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}
