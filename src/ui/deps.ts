import type { ReadonlySignal, Signal } from '@preact/signals';
import type { Settings } from '../config/settings';
import type { AccountApi, GameActions, HudModel } from './types';

/** What the shell gives the UI. The UI renders `hud`, writes `settings` and calls `actions`. */
export interface UiDeps {
  readonly hud: ReadonlySignal<HudModel>;
  /** The UI replaces the value with a new object on every change; the shell persists it. */
  readonly settings: Signal<Settings>;
  readonly actions: GameActions;
  /** Shown in Settings; seven taps on it toggle dev mode (D8). */
  readonly version: string;
  readonly devModeChanged?: (on: boolean) => void;
  /** Google sign-in and cloud sync (src/account). */
  readonly account: AccountApi;
}
