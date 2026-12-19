/**
 * Storage and updates share one compact row of actions. A player can always keep playing,
 * and a copy includes changes still waiting for the device.
 */
import { Download, RefreshCw } from 'lucide-preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { en } from '../../strings/en';
import { useUi } from '../context';
import { copyScope, exportSaveCopy } from '../settings/saveFile';

const text = en.settings.progress;

interface NoticeProps {
  readonly kind: 'storage' | 'update';
  readonly message: string;
  readonly canCopy: boolean;
  readonly action?: () => Promise<void>;
  readonly dismiss: () => void;
}

export function SaveNotice({ kind, message, canCopy, action, dismiss }: NoticeProps) {
  const ui = useUi();
  const { announce, env } = ui;
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const busyRef = useRef(false);
  const update = kind === 'update';

  useEffect(() => {
    setNote('');
    announce(message);
  }, [message, announce]);
  useEffect(() => {
    if (!note) return;
    announce(note);
    const timer = env.setTimeout(() => setNote(''), 3500);
    return () => env.clearTimeout(timer);
  }, [note, announce, env]);

  async function run(task: () => Promise<void>) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setNote('');
    try {
      await task();
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function copy() {
    try {
      const outcome = await exportSaveCopy(ui);
      if (outcome !== 'cancelled') setNote(text[outcome]);
    } catch {
      setNote(text.saveTrouble);
    }
  }

  return (
    <section ref={ui.noticeRef} class="nd-update" data-testid={`${kind}-notice`} aria-label={message} aria-busy={busy}>
      <p>{note || message}</p>
      <div class="nd-update-actions">
        {canCopy && (
          <button
            type="button"
            class="nd-button"
            data-variant="outline"
            data-testid={`${kind}-save-copy`}
            aria-disabled={busy || undefined}
            onClick={() => void run(copy)}
          >
            <Download />
            {copyScope(ui) === 'visit' ? text.saveHere : text.save}
          </button>
        )}
        {action && (
          <button
            type="button"
            class="nd-button"
            data-variant={update ? undefined : 'outline'}
            data-testid={update ? 'apply-update' : 'storage-retry'}
            aria-disabled={busy || undefined}
            onClick={() => void run(action)}
          >
            <RefreshCw />
            {update ? en.update.refresh : text.retryStorage}
          </button>
        )}
        <button
          type="button"
          class="nd-button"
          data-variant="quiet"
          data-testid={`${kind}-dismiss`}
          aria-disabled={busy || undefined}
          onClick={() => { if (!busyRef.current) dismiss(); }}
        >
          {update ? en.update.later : text.dismissNotice}
        </button>
      </div>
    </section>
  );
}

export function StorageNotice() {
  const { storage, env, announce } = useUi();
  const [dismissed, setDismissed] = useState('');
  const [slow, setSlow] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const status = storage.status.value;
  const reason = storage.unavailableReason.value;
  const writeFailed = storage.writeFailed.value;

  // Most writes take a moment. A longer wait deserves a copy option too.
  useEffect(() => {
    if (status === 'saved') setDismissed('');
    setSlow(false);
    if (status !== 'saving') return;
    const timer = env.setTimeout(() => setSlow(true), 2000);
    return () => env.clearTimeout(timer);
  }, [status, env]);

  let message = '';
  if (reason === 'unavailable') message = text.bannerUnavailable;
  else if (reason === 'newer') message = text.bannerNewer;
  else if (reason === 'separate') message = text.bannerSeparate;
  else if (status === 'opening' && (storage.hasUnsavedChanges.value || retrying)) message = text.bannerOpening;
  else if (writeFailed || (slow && status === 'saving') || retrying) message = text.bannerUnsaved;
  if (!message || dismissed === message) return null;

  const retry = async () => {
    setRetrying(true);
    try {
      const ok = await storage.retryStorage();
      announce(ok ? text.retryStorageWorked : text.retryStorageStillUnavailable);
    } finally {
      setRetrying(false);
    }
  };

  return (
    <SaveNotice
      kind="storage"
      message={message}
      canCopy
      action={reason !== 'separate' && (reason === 'unavailable' || writeFailed || retrying) ? retry : undefined}
      dismiss={() => setDismissed(message)}
    />
  );
}
