/**
 * The home's overlay (gate G3, the owner's picks). On screen: the wordmark and Settings at the
 * top, a first-run hint now and then, the caption line, and one Care button at the bottom.
 * Nothing about any dog shows: the dogs show how they are and what they would like in how they
 * move, and a tap on a dog opens nothing (2026-12-17, the owner's word: a menu over the scene
 * breaks the spell); the dog simply notices. The space between lets touches through to the
 * scene, where the dogs are stroked and tapped. Keyboard and switch players reach Pet and Call
 * for each dog through focus-only buttons near the top; outfits are chosen in Settings. There
 * are no tabs yet: they arrive once a second place exists.
 */
import { useComputed } from '@preact/signals';
import { useCallback, useRef, useState } from 'preact/hooks';
import { useUi } from '../context';
import { HintSlot, useFirstRunHints } from '../hints/FirstRunHints';
import { usePageHidden, useStageTouch } from '../hooks';
import { SettingsSheet } from '../settings/SettingsSheet';
import { CaptionLine } from './CaptionLine';
import { Care } from './Care';
import { DogKeys } from './DogKeys';
import { TopBar } from './TopBar';

export function Hud({ paused }: { readonly paused: boolean }) {
  const { hud, actions } = useUi();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [careOpen, setCareOpen] = useState(false);
  const settingsButton = useRef<HTMLButtonElement>(null);
  const pageHidden = usePageHidden(document);
  const hints = useFirstRunHints(paused || settingsOpen || pageHidden);
  const { done } = hints;

  // A touch on the scene: the player has found the dogs, and the Care drawer steps aside.
  useStageTouch(document, useCallback(() => {
    done('pet');
    setCareOpen(false);
  }, [done]));

  const dogs = useComputed(() => hud.value.dogs);
  const caption = useComputed(() => hud.value.caption);

  return (
    <div class="nd-hud">
      <TopBar settingsButton={settingsButton} onOpenSettings={() => setSettingsOpen(true)} />
      <DogKeys
        dogs={dogs.value}
        onPet={(dog) => {
          done('pet');
          actions.pet(dog);
        }}
        onCall={(dog) => actions.call(dog)}
      />
      <div class="nd-hud-fill" />
      <HintSlot current={hints.current} onDone={done} />
      <CaptionLine text={caption.value} />
      <Care
        open={careOpen}
        onOpenChange={(open) => {
          if (open) done('care');
          setCareOpen(open);
        }}
      />
      {settingsOpen && <SettingsSheet onClose={() => setSettingsOpen(false)} returnFocus={settingsButton} />}
    </div>
  );
}
