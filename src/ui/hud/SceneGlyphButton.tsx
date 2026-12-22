import type { LucideIcon } from 'lucide-preact';
import type { JSX, Ref } from 'preact';

type Props = Pick<JSX.ButtonHTMLAttributes<HTMLButtonElement>, 'onClick' | 'aria-expanded' | 'aria-controls' | 'aria-haspopup'> & {
  readonly icon: LucideIcon;
  readonly label: string;
  readonly testId: string;
  readonly buttonRef?: Ref<HTMLButtonElement>;
  readonly paperFill?: JSX.Element;
};

/** Only for controls on the room. The drawer and sheets keep their visible labels. */
export function SceneGlyphButton({ icon: Icon, label, testId, buttonRef, paperFill, ...button }: Props) {
  return (
    <button
      ref={buttonRef}
      type="button"
      class="nd-scene-button"
      data-testid={testId}
      aria-label={label}
      title={label}
      {...button}
    >
      <Icon class="nd-scene-keyline" aria-hidden="true">{paperFill}</Icon>
      <Icon aria-hidden="true" />
    </button>
  );
}
