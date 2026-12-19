import type { ReadonlySignal } from '@preact/signals';
import type { ApplyUpdateOutcome } from '../pwa/update';

/**
 * What the UI uses from src/pwa (the install and update plumbing). mountUi passes the real
 * module; tests pass a fake, so the UI never needs a service worker to render.
 */
export interface PwaApi {
  readonly updateReady: ReadonlySignal<boolean>;
  applyUpdate(): Promise<ApplyUpdateOutcome>;
  readonly installAvailable: ReadonlySignal<boolean>;
  promptInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'>;
  isStandalone(): boolean;
  isIos(): boolean;
}
