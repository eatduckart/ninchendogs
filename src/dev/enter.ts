/** Entering dev mode from inside the game, by the version taps. */
import { note } from './log';
import { startWithReleaseSet } from './releaseSet';
import type { DevHooks } from './types';

export interface DevEntry {
  readonly hostname: string;
  readonly hooks: Pick<DevHooks, 'playsChoices' | 'saveKept'>;
  /** Dev mode can be turned off again while the save is on its way. */
  readonly stillOn: () => boolean;
  readonly reload: () => void;
  readonly open: () => void;
}

/**
 * The January set, or what this device chose before, applies as the game loads: when the home on
 * screen plays something else, it loads again, once. That waits for the save: while the latest change
 * is not on the device, a load would leave it out, so the visit goes on and the tools open here.
 */
export async function enterDevMode({ hostname, hooks, stillOn, reload, open }: DevEntry): Promise<void> {
  if (!startWithReleaseSet(hostname) && hooks.playsChoices()) return open();
  const kept = await hooks.saveKept();
  if (!stillOn()) return;
  if (kept) return reload();
  note('Dev mode is on, but the game was not reloaded: the latest change to the save is not on this device');
  open();
}
