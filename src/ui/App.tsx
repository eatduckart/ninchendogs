/**
 * The UI root. It mirrors the HudModel phase onto the host element (#app[data-phase]) for CSS
 * and tests, shows the loading, retry or home view, and sends captions and account outcomes
 * through the active polite live region.
 */
import { useComputed, useSignal, useSignalEffect } from '@preact/signals';
import { useRef, useState } from 'preact/hooks';
import { createAccountAnnouncer } from './accountAnnounce';
import { UiContext, type Ui } from './context';
import type { UiDeps } from './deps';
import type { UiEnv } from './env';
import { PHONE_LANDSCAPE_QUERY, useMediaQuery } from './hooks';
import { Hud } from './hud/Hud';
import { createLiveAnnouncer } from './live';
import { RotateOverlay } from './overlays/RotateOverlay';
import { UpdatePrompt } from './overlays/UpdatePrompt';
import type { PwaApi } from './pwa';
import { LoadingView } from './views/LoadingView';
import { RetryView } from './views/RetryView';

export interface AppProps extends UiDeps {
  /** The element the UI renders into (#app). */
  readonly host: HTMLElement;
  readonly pwa: PwaApi;
  readonly env: UiEnv;
}

export function App(props: AppProps) {
  const { host, hud, settings, env, account } = props;
  const live = useRef<HTMLDivElement>(null);
  const sheetLive = useRef<HTMLDivElement>(null);
  const settingsButton = useRef<HTMLButtonElement>(null);
  const closeBack = useRef<HTMLButtonElement>(null);
  const notice = useSignal<HTMLElement | null>(null);
  const [announce] = useState(() =>
    createLiveAnnouncer({
      get textContent(): string {
        return (sheetLive.current ?? live.current)?.textContent ?? '';
      },
      set textContent(text: string) {
        // Resolve at delivery time: the player can open or close Settings while a line is queued.
        const region = sheetLive.current ?? live.current;
        if (region) region.textContent = text;
      },
    }),
  );
  // The shell's dependencies are fixed for the life of the page.
  const [ui] = useState<Ui>(() => ({
    ...props, announce, sheetLive, settingsButton, closeBack, wayBackSaid: { current: false },
    noticeRef(node) {
      const previous = notice.peek();
      if (!node && previous?.contains(previous.ownerDocument.activeElement)) (settingsButton.current ?? closeBack.current)?.focus();
      notice.value = node;
    },
  }));

  const phase = useComputed(() => hud.value.phase);
  const motion = useComputed(() => settings.value.reducedMotion);
  const caption = useComputed(() => hud.value.caption);
  useSignalEffect(() => {
    host.dataset.phase = phase.value;
  });
  useSignalEffect(() => {
    host.ownerDocument.documentElement.dataset.motion = motion.value;
  });
  useSignalEffect(() => {
    const text = caption.value;
    if (text) announce(text);
  });
  // Sign-in and sync outcomes are read out here, wherever the player is.
  const [announceAccount] = useState(() => createAccountAnnouncer(announce));
  useSignalEffect(() => announceAccount(account.view.value));
  const sideways = useMediaQuery(PHONE_LANDSCAPE_QUERY, env.matchMedia);

  return (
    <UiContext.Provider value={ui}>
      <div class="nd-column">
        <UpdatePrompt homeReady={phase.value === 'ready'} />
        {phase.value === 'ready' ? <Hud paused={sideways} noticeOpen={notice.value !== null} /> : phase.value === 'retry' ? <RetryView /> : <LoadingView />}
      </div>
      {sideways && <RotateOverlay />}
      <div ref={live} class="nd-sr-only" role="status" />
    </UiContext.Provider>
  );
}
