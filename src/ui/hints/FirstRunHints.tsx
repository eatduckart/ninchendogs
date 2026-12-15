import { useEffect, useState } from 'preact/hooks';
import { en as s } from '../../strings/en';
import { useUi } from '../context';
import type { PwaApi } from '../pwa';
import { createOnceStore } from '../storage';
import { InstallHelp } from './InstallHelp';
import { createHintSequence } from './sequence';

export const INSTALL_CARD = 'install-ios';
export type HintId = keyof typeof s.hints | typeof INSTALL_CARD;

/**
 * The first-run cards in the order they appear: stroke a dog to pet them, tap a dog for their
 * card, open Care for the rest. The install card comes last, only on iPhone Safari.
 */
export function firstRunCards(pwa: Pick<PwaApi, 'isIos' | 'isStandalone'>): HintId[] {
  const cards: HintId[] = ['pet', 'card', 'care'];
  if (pwa.isIos() && !pwa.isStandalone()) cards.push(INSTALL_CARD);
  return cards;
}

export interface FirstRunHints {
  readonly current: HintId | null;
  readonly done: (id: HintId) => void;
}

export function useFirstRunHints(paused: boolean): FirstRunHints {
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
  useEffect(() => sequence.setPaused(paused), [sequence, paused]);
  // The card's own text is hidden from screen readers, so the live region reads it once.
  useEffect(() => {
    if (current && current !== INSTALL_CARD) announce(s.hints[current]);
  }, [current, announce]);
  return { current, done: sequence.done };
}

export function HintSlot({ current, onDone }: {
  readonly current: HintId | null;
  readonly onDone: (id: HintId) => void;
}) {
  return (
    <div class="nd-hint-slot">
      {current === INSTALL_CARD && <InstallHelp onDismiss={() => onDone(INSTALL_CARD)} />}
      {current !== null && current !== INSTALL_CARD && (
        <p class="nd-hint" aria-hidden="true">{s.hints[current]}</p>
      )}
    </div>
  );
}
