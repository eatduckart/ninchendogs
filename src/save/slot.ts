/**
 * Which save slot a session uses. Preview deploys never touch the real save, and dev-mode
 * cheats run in a sandbox slot that is never synced, so they can never reach the real save.
 */
import { isPreviewHost } from '../config/firebase';
import type { SaveSlot } from './types';

/** The slots that may live in the cloud. The sandbox never syncs, so it is not one of them. */
export type CloudSlot = Exclude<SaveSlot, 'sandbox'>;
export const CLOUD_SLOTS: readonly CloudSlot[] = ['main', 'preview'];

/** The device and cloud slot this host uses outside the sandbox: previews never touch the real one. */
export function cloudSlotFor(hostname: string): CloudSlot {
  return isPreviewHost(hostname) ? 'preview' : 'main';
}

export function saveSlotFor(hostname: string, sandbox: boolean): SaveSlot {
  return sandbox ? 'sandbox' : cloudSlotFor(hostname);
}
