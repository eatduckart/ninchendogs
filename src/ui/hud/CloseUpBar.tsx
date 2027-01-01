import { ChevronLeft } from 'lucide-preact';
import type { Ref } from 'preact';
import { en } from '../../strings/en';
import { useUi } from '../context';
import { SceneGlyphButton } from './SceneGlyphButton';

export function CloseUpBar({ back }: { readonly back: Ref<HTMLButtonElement> }) {
  const { actions } = useUi();
  return (
    <div class="nd-close-bar">
      <SceneGlyphButton
        icon={ChevronLeft}
        label={en.care.back}
        testId="close-up-back"
        buttonRef={back}
        onClick={() => actions.leaveCloseUp()}
      />
    </div>
  );
}
