/**
 * The home's overlay (gate G3, the owner's picks). On screen: the wordmark and Settings at the
 * top, a first-run hint now and then (or, once per device, the sign-in card), the caption line,
 * and one Care button at the bottom.
 * The dogs show how they are and what they would like in how they move. A tap gets a warm
 * notice. With G20 it also brings the camera closer. The room controls wait until Back,
 * leaving the scene clear for strokes and a focus-only Pet key for the selected dog.
 */
import { useComputed, useSignal } from '@preact/signals';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { useUi } from '../context';
import { HintSlot, useFirstRunHints } from '../hints/FirstRunHints';
import { DeleteStepCard, SignInCard, useDeleteCard, useSignInOffer } from '../hints/SignInCard';
import { usePageHidden, useStageTouch } from '../hooks';
import { SettingsSheet } from '../settings/SettingsSheet';
import { CaptionLine } from './CaptionLine';
import { Care } from './Care';
import { CloseUpBar } from './CloseUpBar';
import { DogKeys } from './DogKeys';
import { TopBar } from './TopBar';
import { useHudInsets } from './useHudInsets';

export function Hud({ paused, noticeOpen }: { readonly paused: boolean; readonly noticeOpen: boolean }) {
  const { hud, actions, account, settingsButton } = useUi();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [careOpen, setCareOpen] = useState(false);
  const subject = useComputed(() => hud.value.closeUp);
  const close = subject.value !== null;
  const closeEnabled = useComputed(() => (hud.value.features?.['home.closeUp'] ?? 'room') !== 'room');
  const back = useRef<HTMLButtonElement>(null);
  const wardrobe = useSignal(false);
  const returnTo = useRef<HTMLButtonElement | null>(null);
  const pageHidden = usePageHidden(document);
  // An account card (the sign-in offer, or a deletion waiting on the player) holds the hint slot;
  // the first-run hints wait meanwhile.
  const [accountCardUp, setAccountCardUp] = useState(false);
  // Don't spend a hint while its space is taken, especially the one-time Home Screen card.
  const covered = close || careOpen || settingsOpen || noticeOpen;
  const waiting = paused || pageHidden || covered;
  const hints = useFirstRunHints(waiting || accountCardUp, closeEnabled.value);
  const { done } = hints;

  // A floor touch still puts the drawer away. With G20, finding a dog completes the hint.
  useStageTouch(document, useCallback(() => {
    if (!closeEnabled.peek()) done('pet');
    setCareOpen(false);
  }, [done, closeEnabled]));

  useLayoutEffect(() => { wardrobe.value = false; }, [subject.value, wardrobe]);
  useLayoutEffect(() => {
    if (close) {
      done('pet');
      setCareOpen(false);
      // The Pet key stays mounted. The close-up key returns with the room.
      if (returnTo.current && (returnTo.current === document.activeElement || !returnTo.current.isConnected)) back.current?.focus();
      else returnTo.current = null;
    } else if (returnTo.current) {
      const key = returnTo.current;
      const opener = key.isConnected ? key : document.getElementById(key.id);
      (opener ?? settingsButton.current)?.focus();
      returnTo.current = null;
    }
  }, [close, done, settingsButton]);
  useEffect(() => {
    if ((!close && !closeEnabled.value) || paused) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || careOpen || settingsOpen) return;
      if (wardrobe.peek()) {
        event.preventDefault();
        wardrobe.value = false;
        return;
      }
      // Back can receive Escape before the entry effect replaces this listener.
      if (subject.peek() !== null) event.preventDefault();
      else returnTo.current = null;
      actions.leaveCloseUp();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [close, closeEnabled.value, paused, actions, careOpen, settingsOpen, subject, wardrobe]);

  const tossing = useComputed(() => hud.value.tossViewActive === true);
  const dogs = useComputed(() => subject.value === null ? hud.value.dogs : hud.value.dogs.filter(dog => dog.id === subject.value));
  const caption = useComputed(() => hud.value.caption);
  const controls = useComputed(() => hud.value.features?.['hud.sceneControls'] ?? 'plates');
  const iconsOnly = controls.value !== 'plates';

  const offer = useSignInOffer(!waiting && !tossing.value && hints.current === null);
  // Keep the same invitation pending while another control needs the space. The original
  // timer, announcement and Later choice belong to the offer, independent of its visibility.
  const showOffer = offer.showing && !covered && !tossing.value;
  const overlay = useHudInsets(actions, careOpen || wardrobe.value, tossing.value, showOffer, close);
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
        onCloseUp={close || !closeEnabled.value ? undefined : (dog, key) => {
          returnTo.current = key;
          actions.enterCloseUp(dog);
          if (subject.peek() !== dog) returnTo.current = null;
        }}
      />
      <div class="nd-hud-fill" />
      {deleteStep && !covered ? (
        <div class="nd-hint-slot"><DeleteStepCard returnFocus={settingsButton} /></div>
      ) : showOffer ? (
        <div class="nd-hint-slot nd-offer"><SignInCard onLater={offer.dismiss} returnFocus={settingsButton} /></div>
      ) : (
        <HintSlot current={covered ? null : hints.current} onDone={done} returnFocus={settingsButton} iconsOnly={iconsOnly} closeEnabled={closeEnabled.value} />
      )}
      <CaptionLine text={caption.value} />
      {close ? (
        <CloseUpBar back={back} dog={dogs.value[0]} open={wardrobe.value} onOpenChange={open => { wardrobe.value = open; }} />
      ) : (
        <Care
          iconsOnly={iconsOnly}
          open={careOpen}
          onOpenChange={(open) => {
            if (open) done('care');
            setCareOpen(open);
          }}
        />
      )}
      {settingsOpen && <SettingsSheet onClose={() => setSettingsOpen(false)} returnFocus={settingsButton} />}
    </div>
  );
}
