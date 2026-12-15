import { createContext } from 'preact';
import { useContext } from 'preact/hooks';
import type { UiDeps } from './deps';
import type { UiEnv } from './env';
import type { PwaApi } from './pwa';

export interface Ui extends UiDeps {
  readonly pwa: PwaApi;
  readonly env: UiEnv;
  /** Speaks a short line through the polite live region. */
  readonly announce: (text: string) => void;
}

export const UiContext = createContext<Ui | null>(null);

export function useUi(): Ui {
  const ui = useContext(UiContext);
  if (!ui) throw new Error('UI components render inside <App>.');
  return ui;
}
