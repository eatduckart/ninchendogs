/**
 * The player chooses Refresh or Later. A waiting update and a storage notice share one place
 * above home, so their controls never crowd each other out.
 */
import { useEffect, useState } from 'preact/hooks';
import type { ApplyUpdateOutcome } from '../../pwa/update';
import { en } from '../../strings/en';
import { useUi } from '../context';
import { SaveNotice, StorageNotice } from './StorageNotice';

type BlockedReason = Extract<ApplyUpdateOutcome, { status: 'blocked' }>['reason'];

function blockedMessage(reason: BlockedReason): string {
  if (reason === 'update') return en.update.tryLater;
  if (reason === 'unavailable') return en.update.blockedUnavailable;
  if (reason === 'newer') return en.update.blockedNewer;
  if (reason === 'separate') return en.update.blockedSeparate;
  if (reason === 'other-profile') return en.update.blockedOther;
  return en.update.blockedWait;
}

export function UpdatePrompt({ homeReady }: { readonly homeReady: boolean }) {
  const { pwa, storage } = useUi();
  const [later, setLater] = useState(false);
  const [blocked, setBlocked] = useState<BlockedReason | null>(null);
  const saved = storage.status.value === 'saved' && !storage.hasUnsavedChanges.value;
  useEffect(() => {
    if (saved && blocked !== 'update' && blocked !== 'other-profile') setBlocked(null);
  }, [saved, blocked]);

  if (!pwa.updateReady.value || later) return homeReady ? <StorageNotice /> : null;

  const reason = (storage.hasUnsavedChanges.value && storage.unavailableReason.value) || blocked;
  const refresh = async () => {
    if (reason === 'unavailable') await storage.retryStorage();
    const result = await pwa.applyUpdate();
    if (result.status === 'blocked') setBlocked(result.reason);
  };

  return (
    <SaveNotice
      kind="update"
      message={reason ? blockedMessage(reason) : en.update.ready}
      canCopy={Boolean(reason) && reason !== 'update' && reason !== 'other-profile'}
      action={reason === 'newer' || reason === 'separate' ? undefined : refresh}
      dismiss={() => setLater(true)}
    />
  );
}
