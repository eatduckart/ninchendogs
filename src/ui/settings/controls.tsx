/**
 * The few form controls Settings and a dog's card need, all native inputs underneath (so
 * keyboards, screen readers and switch access behave as expected) drawn as 44px tiles and
 * switches.
 */
import { Check } from 'lucide-preact';
import { useId } from 'preact/hooks';
import { DogMark } from '../DogMark';

export function Switch({ label, checked, onChange }: {
  readonly label: string;
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
}) {
  return (
    <label class="nd-switch">
      <span>{label}</span>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        onChange={(event) => onChange(event.currentTarget.checked)}
      />
      <span class="nd-switch-track" aria-hidden="true" />
    </label>
  );
}

export interface ChoiceOption<T extends string> {
  readonly id: T;
  readonly label: string;
}

/**
 * One choice from a few: radio tiles. The chosen tile also carries a check mark. A group about
 * one dog may carry that dog's mark beside its legend.
 */
export function Choices<T extends string>({ legend, mark, value, options, onChange }: {
  readonly legend: string;
  readonly mark?: string | null;
  readonly value: T;
  readonly options: readonly ChoiceOption<T>[];
  readonly onChange: (value: T) => void;
}) {
  const name = useId();
  return (
    <fieldset class="nd-choices">
      <legend>
        {mark !== undefined && <DogMark src={mark} size="small" />}
        <span>{legend}</span>
      </legend>
      {options.map((option) => (
        <Tile
          key={option.id}
          type="radio"
          name={name}
          label={option.label}
          checked={option.id === value}
          onChange={() => onChange(option.id)}
        />
      ))}
    </fieldset>
  );
}

/**
 * A labelled tile around a native radio or checkbox. A checkbox shows what its owner decides:
 * a tap the owner declines (the choice does not change) leaves the box as it was. A tile that
 * stands for a dog may carry the dog's mark beside the name.
 */
export function Tile({ type, name, label, mark, checked, disabled = false, onChange, testId }: {
  readonly type: 'radio' | 'checkbox';
  readonly name?: string;
  readonly label: string;
  readonly mark?: string | null;
  readonly checked: boolean;
  readonly disabled?: boolean;
  readonly onChange: () => void;
  readonly testId?: string;
}) {
  return (
    <label class="nd-choice" data-checked={checked ? '' : undefined} data-disabled={disabled ? '' : undefined}>
      <input
        type={type}
        name={name}
        checked={checked}
        disabled={disabled}
        data-testid={testId}
        onChange={(event) => {
          const input = event.currentTarget;
          onChange();
          // Preact compares the next render with the box itself, so this only matters when
          // nothing re-renders, and the box then keeps its state.
          if (type === 'checkbox') input.checked = checked;
        }}
      />
      {checked && <Check aria-hidden="true" />}
      {mark !== undefined && <DogMark src={mark} size="small" />}
      <span>{label}</span>
    </label>
  );
}
