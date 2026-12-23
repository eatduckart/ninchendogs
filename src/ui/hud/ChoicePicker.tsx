import { ChevronLeft } from 'lucide-preact';
import { useId, useLayoutEffect, useRef } from 'preact/hooks';
import { en as s } from '../../strings/en';

export interface PickerOption<T extends string> {
  readonly id: T;
  readonly label: string;
  /**
   * A short, visible reason this choice cannot be picked just now (a toy a dog is holding, say).
   * The choice still shows and keeps its place and focus, marked unavailable, with the reason in
   * words under its label; picking it does nothing.
   */
  readonly unavailable?: string;
}

/**
 * Food or Toy replaces the drawer's four buttons. Back comes first, followed by
 * the choices in one row at ordinary size, wrapping by whole button at larger sizes.
 * The first choice receives focus. Back or Escape returns focus to the opener.
 */
export function ChoicePicker<T extends string>({ id, testIdPrefix, title, options, reserveNotes, onPick, onClose }: {
  readonly id: string;
  /** Each choice carries data-testid "<prefix>-<choice id>" (shared with the smoke test). */
  readonly testIdPrefix: string;
  readonly title: string;
  readonly options: readonly PickerOption<T>[];
  /** Allow for every possible note so a status change never moves a neighbour under a finger. */
  readonly reserveNotes?: readonly string[];
  readonly onPick: (choice: T) => void;
  readonly onClose: () => void;
}) {
  const titleId = useId();
  const first = useRef<HTMLButtonElement>(null);
  // Before paint, so a key pressed straight away already reaches the picker.
  useLayoutEffect(() => first.current?.focus(), []);
  return (
    <div id={id} class="nd-picker" role="group" aria-labelledby={titleId}>
      <p id={titleId} class="nd-sr-only">{title}</p>
      <button type="button" class="nd-care nd-picker-back" data-testid="care-back" aria-label={s.care.back} onClick={onClose}>
        <ChevronLeft aria-hidden="true" />
      </button>
      {options.map((option, index) => (
        <button
          key={option.id}
          ref={index === 0 ? first : undefined}
          type="button"
          class={reserveNotes ? 'nd-care nd-picker-sized' : 'nd-care'}
          data-choice={option.id}
          data-testid={`${testIdPrefix}-${option.id}`}
          aria-disabled={option.unavailable === undefined ? undefined : 'true'}
          onClick={() => {
            if (option.unavailable === undefined) onPick(option.id);
          }}
        >
          <span class="nd-picker-copy">
            {option.label}
            {option.unavailable !== undefined && (
              <>{' '}<span class="nd-picker-note">{option.unavailable}</span></>
            )}
          </span>
          {reserveNotes?.map((note, i) => (
            <span key={i} class="nd-picker-copy nd-picker-measure" aria-hidden="true" data-label={option.label} data-note={note} />
          ))}
        </button>
      ))}
    </div>
  );
}
