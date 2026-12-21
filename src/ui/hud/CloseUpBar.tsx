import { ChevronLeft, Shirt } from 'lucide-preact';
import type { Ref } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { en } from '../../strings/en';
import { useUi } from '../context';
import { outfitOptions } from '../settings/WardrobeSection';
import type { DogChip } from '../types';
import { ChoicePicker } from './ChoicePicker';
import { SceneGlyphButton } from './SceneGlyphButton';

export function CloseUpBar({ back, dog, open, onOpenChange }: {
  readonly back: Ref<HTMLButtonElement>;
  readonly dog: DogChip | undefined;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}) {
  const { actions } = useUi();
  const wardrobe = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  const available = !!dog?.outfits.length;
  useLayoutEffect(() => {
    if (!open && wasOpen.current) wardrobe.current?.focus();
    wasOpen.current = open;
  }, [open]);

  return (
    <div class="nd-close-bar">
      {open && dog && available ? (
        <div class="nd-care-drawer nd-wardrobe">
          <ChoicePicker
            id="nd-wardrobe-picker"
            testIdPrefix="wardrobe"
            backTestId="wardrobe-back"
            title={en.outfits.forDog(dog.name)}
            options={outfitOptions(dog)}
            selected={dog.outfit}
            onPick={choice => actions.setOutfit(dog.id, choice)}
            onClose={() => onOpenChange(false)}
          />
        </div>
      ) : (
        <>
          <SceneGlyphButton
            icon={ChevronLeft}
            label={en.care.back}
            testId="close-up-back"
            buttonRef={back}
            onClick={() => actions.leaveCloseUp()}
          />
          {available && (
            <SceneGlyphButton
              icon={Shirt}
              label={en.outfits.title}
              testId="close-up-wardrobe"
              buttonRef={wardrobe}
              onClick={() => onOpenChange(true)}
            />
          )}
        </>
      )}
    </div>
  );
}
