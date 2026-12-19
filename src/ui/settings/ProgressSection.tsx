/**
 * Save a copy and load a copy (guardrail 8: no second loss). Loading always merges into the
 * progress on this device and never replaces it, and the wording says so. Also reports calm
 * device-storage status when storage is still opening, unavailable (memory-only play) or a
 * write has not finished yet, with a retry action alongside Save a copy.
 */
import { Download, RefreshCw, Upload } from 'lucide-preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { en as s } from '../../strings/en';
import { useUi } from '../context';
import { useKeepFocus } from './accountParts';
import { copyScope, exportSaveCopy } from './saveFile';

type Result = 'saved' | 'savedHere' | 'waitForCopy' | 'loaded' | 'saveTrouble' | 'loadTrouble' | 'retry';

export function ProgressSection() {
  const ui = useUi();
  const { account, actions, storage } = ui;
  const session = account.view.value.session;
  const current = () => account.view.peek().session === session;
  const pickerSession = useRef(session);
  const [pending, setPending] = useState<'file' | 'retry' | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  useLayoutEffect(() => setResult(null), [session]);
  const busy = pending !== null;
  const busyRef = useRef(false);
  const section = useRef<HTMLElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const scope = copyScope(ui);
  const storageStatus = storage.status.value;
  const unavailableReason = storage.unavailableReason.value;
  const writeFailed = storage.writeFailed.value;

  const text = s.settings.progress;
  let storageNote = '';
  if (storageStatus === 'opening') storageNote = text.storageOpening;
  else if (unavailableReason === 'newer') storageNote = text.storageNewer;
  else if (unavailableReason === 'separate') storageNote = text.storageSeparate;
  else if (unavailableReason === 'unavailable') storageNote = text.storageUnavailable;
  else if (writeFailed) storageNote = text.storageUnsaved;
  else if (storageStatus === 'saving' || storageStatus === 'unsaved') storageNote = text.storageSaving;
  const canRetryStorage = unavailableReason !== 'separate' && (unavailableReason === 'unavailable' || writeFailed || pending === 'retry');
  // If Try again leaves while focused, the first remaining action is Save a copy.
  useKeepFocus(section, canRetryStorage ? 'retry' : 'copy');

  // A delayed write can finish after Try again returns. Read its current state on each render.
  let status = '';
  if (result === 'retry') {
    if (storageStatus === 'saved') status = text.retryStorageWorked;
    else if (canRetryStorage || storageStatus === 'opening') status = text.retryStorageStillUnavailable;
  } else if (result) status = text[result];

  const run = async (task: 'export' | 'retry' | File) => {
    if (busyRef.current || !current()) return;
    busyRef.current = true;
    setPending(task === 'retry' ? 'retry' : 'file');
    setResult(null);
    try {
      if (task === 'export') {
        const outcome = await exportSaveCopy(ui);
        if (outcome !== 'cancelled' && current()) setResult(outcome);
      } else if (task === 'retry') {
        await storage.retryStorage();
        if (current()) setResult('retry');
      } else {
        await actions.importSave(task);
        if (current()) setResult('loaded');
      }
    } catch {
      if (current()) setResult(task === 'retry' ? 'retry' : task === 'export' ? 'saveTrouble' : 'loadTrouble');
    } finally {
      busyRef.current = false;
      setPending(null);
    }
  };

  return (
    <section ref={section} class="nd-section nd-progress-section" aria-busy={busy}>
      <h3 class="nd-subtitle">{text.title}</h3>
      {storageNote && (
        <p class="nd-helper" data-testid="storage-status" data-storage={storageStatus}>
          {storageNote}
        </p>
      )}
      <div class="nd-actions">
        <button
          type="button"
          class="nd-button"
          data-variant="outline"
          data-testid="save-copy"
          aria-disabled={busy || scope === 'opening' || undefined}
          onClick={() => { if (scope !== 'opening') void run('export'); }}
        >
          <Download />
          {scope === 'visit' ? text.saveHere : text.save}
        </button>
        <button
          type="button"
          class="nd-button"
          data-variant="outline"
          data-testid="load-copy"
          aria-disabled={busy || undefined}
          onClick={() => {
            if (busyRef.current || !current()) return;
            pickerSession.current = session;
            fileInput.current?.click();
          }}
        >
          <Upload />
          {text.load}
        </button>
        {canRetryStorage && (
          <button
            type="button"
            class="nd-button"
            data-variant="outline"
            data-testid="retry-storage"
            aria-disabled={busy || undefined}
            onClick={() => void run('retry')}
          >
            <RefreshCw />
            {text.retryStorage}
          </button>
        )}
      </div>
      <input
        ref={fileInput}
        type="file"
        accept=".json,application/json"
        class="nd-sr-only"
        tabIndex={-1}
        aria-hidden="true"
        data-testid="load-copy-file"
        onChange={(event) => {
          const input = event.currentTarget;
          const file = input.files?.[0];
          // Cleared so choosing the same file again still counts as a change.
          input.value = '';
          if (file && pickerSession.current === session) void run(file);
        }}
      />
      <p class="nd-helper">{text.loadNote}</p>
      <p class="nd-status" role="status">{status}</p>
    </section>
  );
}
