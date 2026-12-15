/**
 * Save a copy and load a copy (guardrail 8: no second loss). Loading always merges into the
 * progress on this device and never replaces it, and the wording says so.
 */
import { Download, Upload } from 'lucide-preact';
import { useRef, useState } from 'preact/hooks';
import { en as s } from '../../strings/en';
import { useUi } from '../context';

/** The local calendar date, as the file name shows it. */
function localDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function ProgressSection() {
  const { actions, env, pwa } = useUi();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);

  const saveCopy = async () => {
    setBusy(true);
    setStatus('');
    try {
      const blob = await actions.exportSave();
      const result = await env.saveFile(blob, s.settings.progress.fileName(localDate(new Date())), { share: pwa.isIos() });
      if (result === 'saved') setStatus(s.settings.progress.saved);
    } catch {
      setStatus(s.settings.progress.saveTrouble);
    } finally {
      setBusy(false);
    }
  };

  const loadCopy = async (file: File) => {
    setBusy(true);
    setStatus('');
    try {
      await actions.importSave(file);
      setStatus(s.settings.progress.loaded);
    } catch {
      setStatus(s.settings.progress.loadTrouble);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section class="nd-section" aria-busy={busy}>
      <h3 class="nd-subtitle">{s.settings.progress.title}</h3>
      <div class="nd-actions">
        <button type="button" class="nd-button" data-variant="outline" data-testid="save-copy" disabled={busy} onClick={() => void saveCopy()}>
          <Download />
          {s.settings.progress.save}
        </button>
        <button type="button" class="nd-button" data-variant="outline" data-testid="load-copy" disabled={busy} onClick={() => fileInput.current?.click()}>
          <Upload />
          {s.settings.progress.load}
        </button>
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
          if (file) void loadCopy(file);
        }}
      />
      <p class="nd-helper">{s.settings.progress.loadNote}</p>
      <p class="nd-status" role="status">{status}</p>
    </section>
  );
}
