import { createContext, type RefCallback, type RefObject } from 'preact';
import { useContext } from 'preact/hooks';
import type { UiDeps } from './deps';
import type { UiEnv } from './env';
import type { PwaApi } from './pwa';

export interface Ui extends UiDeps {
  readonly pwa: PwaApi;
  readonly env: UiEnv;
  /** Speaks a short line through the polite live region. */
  readonly announce: (text: string) => void;
  /** While a modal sheet is open, the rest of the page is inert. */
  readonly sheetLive: RefObject<HTMLDivElement>;
  /** Only a mounted notice takes space above home, even when an update is still ready. */
  readonly noticeRef: RefCallback<HTMLElement>;
  readonly settingsButton: RefObject<HTMLButtonElement>;
  /** Back in a close view (G20), there in place of Settings. */
  readonly closeBack: RefObject<HTMLButtonElement>;
  /** Whether the way back from a close view has been read out since the page loaded. */
  readonly wayBackSaid: { current: boolean };
}

export const UiContext = createContext<Ui | null>(null);

export function useUi(): Ui {
  const ui = useContext(UiContext);
  if (!ui) throw new Error('UI components render inside <App>.');
  return ui;
}
