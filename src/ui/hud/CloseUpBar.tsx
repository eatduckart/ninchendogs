import { ChevronLeft } from 'lucide-preact';
import type { Ref } from 'preact';
import { en } from '../../strings/en';
import { SceneGlyphButton } from './SceneGlyphButton';

export function CloseUpBar({ back, onBack }: { readonly back: Ref<HTMLButtonElement>; readonly onBack: () => void }) {
  return (
    <div class="nd-close-bar">
      <SceneGlyphButton
        icon={ChevronLeft}
        label={en.care.back}
        testId="close-up-back"
        buttonRef={back}
        onClick={onBack}
      />
    </div>
  );
}
