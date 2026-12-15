/**
 * The home's overlay: top bar, a chip per dog, first-run hints, the caption line and the care
 * tray. The space between them lets touches through to the scene, where the dogs are stroked.
 */
import { useComputed } from '@preact/signals';
import { useCallback, useRef, useState } from 'preact/hooks';
import { useUi } from '../context';
import { HintSlot, useFirstRunHints } from '../hints/FirstRunHints';
import { usePageHidden, useStageTouch } from '../hooks';
import { SettingsSheet } from '../settings/SettingsSheet';
import { CaptionLine } from './CaptionLine';
import { CareTray } from './CareTray';
import { DogChips } from './DogChips';
import { TopBar } from './TopBar';

export function Hud({ paused }: { readonly paused: boolean }) {
  const { hud, actions } = useUi();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const settingsButton = useRef<HTMLButtonElement>(null);
  const pageHidden = usePageHidden(document);
  const hints = useFirstRunHints(paused || settingsOpen || pageHidden);
  const { done } = hints;
  useStageTouch(document, useCallback(() => done('pet'), [done]));

  const dogs = useComputed(() => hud.value.dogs);
  const caption = useComputed(() => hud.value.caption);

  return (
    <div class="nd-hud">
      <TopBar settingsButton={settingsButton} onOpenSettings={() => setSettingsOpen(true)} />
      <DogChips
        dogs={dogs.value}
        onCall={(dog) => {
          done('call');
          actions.call(dog);
        }}
        onPet={(dog) => {
          done('pet');
          actions.pet(dog);
        }}
      />
      <div class="nd-hud-fill" />
      <HintSlot current={hints.current} onDone={done} />
      <CaptionLine text={caption.value} />
      <CareTray
        onTap={(button) => {
          if (button === 'food') done('food');
        }}
      />
      {settingsOpen && <SettingsSheet onClose={() => setSettingsOpen(false)} returnFocus={settingsButton} />}
    </div>
  );
}
