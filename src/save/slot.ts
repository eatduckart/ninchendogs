/**
 * Which save slot a session uses. Preview deploys never touch the real save, and dev-mode
 * cheats run in a sandbox slot that is never synced, so they can never reach the real save.
 */
import { isPreviewHost } from '../config/firebase';
import type { SaveSlot } from './types';

export function saveSlotFor(hostname: string, sandbox: boolean): SaveSlot {
  if (sandbox) return 'sandbox';
  return isPreviewHost(hostname) ? 'preview' : 'main';
}
