import type { RefObject } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { en as s } from '../../strings/en';
import { useUi } from '../context';
import { CARE_OPEN_ICON } from '../icons';
import type { PwaApi } from '../pwa';
import { createOnceStore } from '../storage';
import { InstallHelp } from './InstallHelp';
import { createHintSequence, HINT_SHOWN_MS } from './sequence';

export const INSTALL_CARD = 'install-ios';
const RETURN_HINT = 'close-return';
export type HintId = keyof typeof s.hints | typeof INSTALL_CARD;

/**
 * The first-run cards in the order they appear: stroke a dog to pet them, then open Care for the
 * rest. The install card comes last, only on iPhone Safari.
 */
export function firstRunCards(pwa: Pick<PwaApi, 'isIos' | 'isStandalone'>): HintId[] {
  const cards: HintId[] = ['pet', 'care'];
  if (pwa.isIos() && !pwa.isStandalone()) cards.push(INSTALL_CARD);
  return cards;
}

export interface FirstRunHints {
  readonly current: HintId | null;
  readonly done: (id: HintId) => void;
}

function hintLine(id: keyof typeof s.hints, closeEnabled: boolean): string {
  return id === 'pet' && closeEnabled ? s.hud.closeUpHint : s.hints[id];
}

export function useFirstRunHints(paused: boolean, closeEnabled: boolean): FirstRunHints {
  const { env, pwa, announce } = useUi();
  const [current, setCurrent] = useState<HintId | null>(null);
  const [sequence] = useState(() =>
    createHintSequence(firstRunCards(pwa), {
      store: createOnceStore(env.storage),
      setTimeout: env.setTimeout,
      clearTimeout: env.clearTimeout,
      now: env.now,
      sticky: [INSTALL_CARD],
      onChange: setCurrent,
    }),
  );
  useEffect(() => {
    sequence.start();
    return () => sequence.dispose();
  }, [sequence]);
  useLayoutEffect(() => sequence.setPaused(paused), [sequence, paused]);
  // The short hints are read once. The install card has accessible steps, so announce only its title.
  useEffect(() => {
    if (current) announce(current === INSTALL_CARD ? s.installHelp.title : hintLine(current, closeEnabled));
  }, [current, announce, closeEnabled]);
  return { current, done: sequence.done };
}

/** The first close visit on this device says once, in a few words, how to get back. Nobody reads it with the page hidden or the phone sideways. */
export function ReturnHint({ paused }: { readonly paused: boolean }) {
  const { env, announce } = useUi();
  const [store] = useState(() => createOnceStore(env.storage));
  const [shown, setShown] = useState(() => !store.has(RETURN_HINT));
  const said = useRef(false);
  useEffect(() => {
    if (!shown || paused) return;
    if (!said.current) announce(s.hud.closeUpReturn);
    said.current = true;
    // Only once it has been there for its time has it been seen.
    const timer = env.setTimeout(() => {
      store.add(RETURN_HINT);
      setShown(false);
    }, HINT_SHOWN_MS);
    return () => env.clearTimeout(timer);
  }, [shown, paused, store, env, announce]);
  if (!shown) return null;
  return <div class="nd-hint-slot"><p class="nd-hint" aria-hidden="true">{s.hud.closeUpReturn}</p></div>;
}

export function HintSlot({ current, onDone, returnFocus, iconsOnly, closeEnabled }: {
  readonly current: HintId | null;
  readonly onDone: (id: HintId) => void;
  readonly returnFocus: RefObject<HTMLElement>;
  readonly iconsOnly: boolean;
  readonly closeEnabled: boolean;
}) {
  // An empty slot would still reserve a row gap above Care at large text sizes.
  if (current === null) return null;
  return (
    <div class="nd-hint-slot">
      {current === INSTALL_CARD ? (
        <InstallHelp onDismiss={() => onDone(INSTALL_CARD)} returnFocus={returnFocus} />
      ) : (
        <p class="nd-hint" aria-hidden="true">
          {iconsOnly && current === 'care' && <CARE_OPEN_ICON aria-hidden="true" />}
          {hintLine(current, closeEnabled)}
        </p>
      )}
    </div>
  );
}
