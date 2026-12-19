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
export function cloudSlotFor(hostname: string, requested: CloudSlot = 'main'): CloudSlot {
  return isPreviewHost(hostname) ? 'preview' : requested;
}

export function saveSlotFor(hostname: string, sandbox: boolean): SaveSlot {
  return sandbox ? 'sandbox' : cloudSlotFor(hostname);
}

/**
 * Which cloud slots clearing the online copy may remove for `slot`.
 * Previews keep their own slot and never remove the main online copy.
 */
export function removableCloudSlotsFor(slot: CloudSlot): readonly CloudSlot[] {
  return slot === 'preview' ? ['preview'] : CLOUD_SLOTS;
}
