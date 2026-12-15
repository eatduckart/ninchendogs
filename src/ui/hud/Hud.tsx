/**
 * The home's overlay (gate G3, the owner's picks). On screen: the wordmark and Settings at the
 * top, a first-run hint now and then, the caption line, and one Care button at the bottom.
 * Nothing about any dog shows until it is asked for: the dogs show what they would like in how
 * they move, and tapping a dog opens its card. The space between lets touches through to the
 * scene, where the dogs are stroked. One panel is open at a time: a dog's card or the Care
 * drawer. A dog's card opens near the top, over the wall and window, and stays short so most of
 * the floor stays in view; a tap anywhere else in the scene puts it away again (that tap is only
 * for the card, so the dogs do not take it as the player pointing somewhere). There are no tabs
 * yet: they arrive once a second place exists.
 */
import { useComputed } from '@preact/signals';
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import type { DogId } from '../../dogs/types';
import { useUi } from '../context';
import { HintSlot, useFirstRunHints } from '../hints/FirstRunHints';
import { usePageHidden, useStageTouch } from '../hooks';
import { SettingsSheet } from '../settings/SettingsSheet';
import { CaptionLine } from './CaptionLine';
import { Care } from './Care';
import { DogCard } from './DogCard';
import { DogKeys } from './DogKeys';
import { TopBar } from './TopBar';

type Panel =
  | { readonly kind: 'care' }
  /** `from` is the button that opened the card, which gets focus back; null after a tap on the dog. */
  | { readonly kind: 'dog'; readonly id: DogId; readonly from: HTMLElement | null }
  | null;

export function Hud({ paused }: { readonly paused: boolean }) {
  const { hud, actions } = useUi();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [panel, setPanel] = useState<Panel>(null);
  // The panel as of the latest change, so a scene tap can say at once whether it put a card away.
  const panelNow = useRef<Panel>(null);
  const show = useCallback((next: Panel) => {
    panelNow.current = next;
    setPanel(next);
  }, []);
  const settingsButton = useRef<HTMLButtonElement>(null);
  const pageHidden = usePageHidden(document);
  const hints = useFirstRunHints(paused || settingsOpen || pageHidden);
  const { done } = hints;

  // A touch on the scene: the player has found the dogs, and the Care drawer steps aside.
  useStageTouch(document, useCallback(() => {
    done('pet');
    if (panelNow.current?.kind === 'care') show(null);
  }, [done, show]));

  const openCard = useCallback((id: DogId, from: HTMLElement | null) => {
    done('card');
    show({ kind: 'dog', id, from });
  }, [done, show]);
  // A tap on a dog opens its card (or switches to it); a tap anywhere else in the scene puts the
  // card away, and is used up by that: the shell keeps it from the dogs.
  useEffect(() => actions.watchSceneTaps((dog) => {
    if (dog !== null) {
      openCard(dog, null);
      return false;
    }
    if (panelNow.current?.kind !== 'dog') return false;
    show(null);
    return true;
  }), [actions, openCard, show]);

  const dogs = useComputed(() => hud.value.dogs);
  const caption = useComputed(() => hud.value.caption);
  const card = panel?.kind === 'dog' ? dogs.value.find((dog) => dog.id === panel.id) ?? null : null;

  // A dog who is not home this session has no card.
  useEffect(() => {
    if (panel?.kind === 'dog' && !card) show(null);
  }, [panel, card, show]);

  const closeCard = () => {
    const from = panel?.kind === 'dog' ? panel.from : null;
    show(null);
    if (from?.isConnected) from.focus();
  };

  return (
    <div class="nd-hud">
      <TopBar settingsButton={settingsButton} onOpenSettings={() => setSettingsOpen(true)} />
      <DogKeys dogs={dogs.value} onOpen={openCard} />
      {card && (
        <DogCard
          dog={card}
          onClose={closeCard}
          onPet={(dog) => {
            done('pet');
            actions.pet(dog);
          }}
          onCall={(dog) => actions.call(dog)}
          onOutfit={(dog, choice) => actions.setOutfit(dog, choice)}
        />
      )}
      <div class="nd-hud-fill" />
      <HintSlot current={hints.current} onDone={done} />
      <CaptionLine text={caption.value} />
      <Care
        open={panel?.kind === 'care'}
        onOpenChange={(open) => {
          if (open) done('care');
          show(open ? { kind: 'care' } : null);
        }}
      />
      {settingsOpen && <SettingsSheet onClose={() => setSettingsOpen(false)} returnFocus={settingsButton} />}
    </div>
  );
}
