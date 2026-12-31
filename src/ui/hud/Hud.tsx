/**
 * The home's overlay (gate G3, the owner's picks). On screen: the wordmark and Settings at the
 * top, a first-run hint now and then (or, once per device, the sign-in card), the caption line,
 * and one Care button at the bottom.
 * Nothing about any dog shows: the dogs show how they are and what they would like in how they
 * move, and a tap on a dog opens nothing (2026-12-17, the owner's word: a menu over the scene
 * breaks the spell); the dog simply notices. The space between lets touches through to the
 * scene, where the dogs are stroked and tapped. Keyboard and switch players reach Pet and Call
 * for each dog through focus-only buttons near the top; outfits are chosen in Settings. There
 * are no tabs yet: they arrive once a second place exists.
 */
import { useComputed } from '@preact/signals';
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { useUi } from '../context';
import { HintSlot, useFirstRunHints } from '../hints/FirstRunHints';
import { DeleteStepCard, SignInCard, useDeleteCard, useSignInOffer } from '../hints/SignInCard';
import { usePageHidden, useStageTouch } from '../hooks';
import { SettingsSheet } from '../settings/SettingsSheet';
import { Shop } from '../shop/Shop';
import { CaptionLine } from './CaptionLine';
import { Care } from './Care';
import { DogKeys } from './DogKeys';
import { TopBar } from './TopBar';
import { useHudInsets } from './useHudInsets';

export function Hud({ paused, noticeOpen }: { readonly paused: boolean; readonly noticeOpen: boolean }) {
  const { hud, actions, account, settingsButton } = useUi();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [careOpen, setCareOpen] = useState(false);
  const [shopOpen, setShopOpen] = useState(false);
  const careButton = useRef<HTMLButtonElement>(null);
  const pageHidden = usePageHidden(document);
  // An account card (the sign-in offer, or a deletion waiting on the player) holds the hint slot;
  // the first-run hints wait meanwhile.
  const [accountCardUp, setAccountCardUp] = useState(false);
  const dragView = useComputed(() => hud.value.features?.['play.dragToss'] === 'drag' && hud.value.tossViewActive);
  // Don't spend a hint while its space is taken, especially the one-time Home Screen card.
  const arranging = useComputed(() => !!hud.value.arranging);
  const covered = careOpen || settingsOpen || shopOpen || noticeOpen || !!dragView.value || arranging.value;
  const waiting = paused || pageHidden || covered;
  const hints = useFirstRunHints(waiting || accountCardUp);
  const { done } = hints;

  // A touch on the scene: the player has found the dogs, and the Care drawer steps aside.
  useStageTouch(document, useCallback(() => {
    done('pet');
    setCareOpen(false);
  }, [done]));

  const tossing = useComputed(() => hud.value.tossViewActive === true);
  const dogs = useComputed(() => hud.value.dogs);
  const caption = useComputed(() => hud.value.caption);
  const controls = useComputed(() => hud.value.features?.['hud.sceneControls'] ?? 'plates');
  const iconsOnly = controls.value !== 'plates';

  const offer = useSignInOffer(!waiting && !tossing.value && hints.current === null);
  // Keep the same invitation pending while another control needs the space. The original
  // timer, announcement and Later choice belong to the offer, independent of its visibility.
  const showOffer = offer.showing && !covered && !tossing.value;
  const overlay = useHudInsets(actions, careOpen || arranging.value, tossing.value, showOffer);
  const deleteStep = useDeleteCard(account.view.value, settingsOpen);
  const cardUp = offer.showing || deleteStep;
  useEffect(() => setAccountCardUp(cardUp), [cardUp]);

  return (
    <div class="nd-hud" ref={overlay} data-scene-controls={controls.value}>
      <TopBar iconsOnly={iconsOnly} settingsButton={settingsButton} onOpenSettings={() => setSettingsOpen(true)} />
      <DogKeys
        dogs={dogs.value}
        onPet={(dog) => {
          done('pet');
          actions.pet(dog);
        }}
        onCall={(dog) => actions.call(dog)}
      />
      <div class="nd-hud-fill" />
      {deleteStep && !covered ? (
        <div class="nd-hint-slot"><DeleteStepCard returnFocus={settingsButton} /></div>
      ) : showOffer ? (
        <div class="nd-hint-slot nd-offer"><SignInCard onLater={offer.dismiss} returnFocus={settingsButton} /></div>
      ) : (
        <HintSlot current={covered ? null : hints.current} onDone={done} returnFocus={settingsButton} iconsOnly={iconsOnly} />
      )}
      <CaptionLine text={caption.value} />
      <Care
        iconsOnly={iconsOnly}
        open={careOpen}
        onOpenChange={(open) => {
          if (open) done('care');
          setCareOpen(open);
        }}
        careButton={careButton}
        onOpenShop={() => setShopOpen(true)}
      />
      {shopOpen && <Shop onClose={() => setShopOpen(false)} returnFocus={careButton} />}
      {settingsOpen && <SettingsSheet onClose={() => setSettingsOpen(false)} returnFocus={settingsButton} />}
    </div>
  );
}
