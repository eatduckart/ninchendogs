/**
 * The home's overlay (gate G3, the owner's picks). On screen: the wordmark and Settings at the
 * top, a first-run hint now and then (or, once per device, the sign-in card), the caption line,
 * and one Care button at the bottom.
 * Nothing about any dog shows: the dogs show how they are and what they would like in how they
 * move, and a tap on a dog opens no menu (2026-12-17, the owner's word: one over the scene breaks
 * the spell); the dog notices, and with G20 (home.closeUp) the camera comes closer. Then only Back
 * is there, and a focus-only Pet key for that dog, until Back. The space between lets touches through
 * to the scene, where the dogs are stroked and tapped. Keyboard and switch players reach Pet and Call
 * for each dog through focus-only buttons near the top; outfits are chosen in Settings. There
 * are no tabs yet: they arrive once a second place exists.
 */
import { useComputed } from '@preact/signals';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { useUi } from '../context';
import { HintSlot, ReturnHint, useFirstRunHints } from '../hints/FirstRunHints';
import { DeleteStepCard, SignInCard, useDeleteCard, useSignInOffer } from '../hints/SignInCard';
import { useBackGesture, usePageHidden, useStageTouch } from '../hooks';
import { SettingsSheet } from '../settings/SettingsSheet';
import { Shop } from '../shop/Shop';
import { CaptionLine } from './CaptionLine';
import { Care } from './Care';
import { CloseUpBar } from './CloseUpBar';
import { DogKeys } from './DogKeys';
import { TopBar } from './TopBar';
import { useHudInsets } from './useHudInsets';

export function Hud({ paused, noticeOpen }: { readonly paused: boolean; readonly noticeOpen: boolean }) {
  const { hud, actions, account, settingsButton, closeBack: back } = useUi();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [careOpen, setCareOpen] = useState(false);
  const [shopOpen, setShopOpen] = useState(false);
  const careButton = useRef<HTMLButtonElement>(null);
  const subject = useComputed(() => hud.value.closeUp);
  const close = subject.value !== null;
  const closeEnabled = useComputed(() => (hud.value.features?.['home.closeUp'] ?? 'room') !== 'room');
  /** The Pet key that came closer: focus goes back to it. */
  const returnTo = useRef<HTMLButtonElement | null>(null);
  const pageHidden = usePageHidden(document);
  // An account card (the sign-in offer, or a deletion waiting on the player) holds the hint slot;
  // the first-run hints wait meanwhile.
  const [accountCardUp, setAccountCardUp] = useState(false);
  const dragView = useComputed(() => hud.value.features?.['play.dragToss'] === 'drag' && hud.value.tossViewActive);
  // Don't spend a hint while its space is taken, especially the one-time Home Screen card.
  const arranging = useComputed(() => !!hud.value.arranging);
  const covered = close || careOpen || settingsOpen || shopOpen || noticeOpen || !!dragView.value || arranging.value;
  const waiting = paused || pageHidden || covered;
  const hints = useFirstRunHints(waiting || accountCardUp, closeEnabled.value);
  const { done } = hints;

  // A touch on the scene: the player has found the dogs, and the Care drawer steps aside. With G20
  // only coming closer to one says so.
  useStageTouch(document, useCallback(() => {
    if (!closeEnabled.peek()) done('pet');
    setCareOpen(false);
  }, [done, closeEnabled]));

  useLayoutEffect(() => {
    if (close) {
      done('pet');
      setCareOpen(false);
      if (returnTo.current && returnTo.current === document.activeElement) back.current?.focus();
      else returnTo.current = null;
    } else if (returnTo.current) {
      (returnTo.current.isConnected ? returnTo.current : settingsButton.current)?.focus();
      returnTo.current = null;
    }
  }, [close, done, settingsButton]);
  // Back goes with the view. Whoever pressed it, or left from it, goes on from Settings, or from the Pet key as before.
  const leave = useCallback(() => {
    if (back.current && back.current === document.activeElement) returnTo.current ??= back.current;
    actions.leaveCloseUp();
  }, [actions, back]);
  // Listening before the view is close: Escape can follow Pet before the effects of coming closer run.
  useEffect(() => {
    if (!closeEnabled.value || paused) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || subject.peek() === null) return;
      event.preventDefault();
      leave();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [closeEnabled.value, paused, leave, subject]);
  useBackGesture(window, close, leave);

  const tossing = useComputed(() => hud.value.tossViewActive === true);
  const dogs = useComputed(() => subject.value === null ? hud.value.dogs : hud.value.dogs.filter((dog) => dog.id === subject.value));
  const caption = useComputed(() => hud.value.caption);
  const controls = useComputed(() => hud.value.features?.['hud.sceneControls'] ?? 'plates');
  const iconsOnly = controls.value !== 'plates';

  const offer = useSignInOffer(!waiting && !tossing.value && hints.current === null);
  // Keep the same invitation pending while another control needs the space. The original
  // timer, announcement and Later choice belong to the offer, independent of its visibility.
  const showOffer = offer.showing && !covered && !tossing.value;
  const overlay = useHudInsets(actions, careOpen || arranging.value, tossing.value, showOffer, close);
  const deleteStep = useDeleteCard(account.view.value, settingsOpen);
  const cardUp = offer.showing || deleteStep;
  useEffect(() => setAccountCardUp(cardUp), [cardUp]);

  return (
    <div class="nd-hud" ref={overlay} data-scene-controls={controls.value}>
      {!close && <TopBar iconsOnly={iconsOnly} settingsButton={settingsButton} onOpenSettings={() => setSettingsOpen(true)} />}
      <DogKeys
        dogs={dogs.value}
        onPet={(dog, key) => {
          if (!closeEnabled.value) done('pet');
          else if (!close) returnTo.current = key;
          actions.pet(dog);
        }}
        onCall={close ? undefined : (dog) => actions.call(dog)}
      />
      <div class="nd-hud-fill" />
      {deleteStep && !covered ? (
        <div class="nd-hint-slot"><DeleteStepCard returnFocus={settingsButton} /></div>
      ) : showOffer ? (
        <div class="nd-hint-slot nd-offer"><SignInCard onLater={offer.dismiss} returnFocus={settingsButton} /></div>
      ) : close ? (
        <ReturnHint paused={paused || pageHidden} />
      ) : (
        <HintSlot current={covered ? null : hints.current} onDone={done} returnFocus={settingsButton} iconsOnly={iconsOnly} closeEnabled={closeEnabled.value} />
      )}
      <CaptionLine text={caption.value} />
      {close ? <CloseUpBar back={back} onBack={leave} /> : (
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
      )}
      {shopOpen && <Shop onClose={() => setShopOpen(false)} returnFocus={careButton} />}
      {settingsOpen && <SettingsSheet onClose={() => setSettingsOpen(false)} returnFocus={settingsButton} />}
    </div>
  );
}
