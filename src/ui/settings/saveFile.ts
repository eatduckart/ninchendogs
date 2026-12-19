/**
 * Puts a save copy in the player's hands. On an iPhone a download from a Home Screen app
 * has nowhere visible to land, so the share sheet ("Save to Files") is offered first;
 * everywhere else, and whenever sharing is unavailable, the file downloads.
 */
import { en } from '../../strings/en';
import type { Ui } from '../context';

export type SaveFileResult = 'saved' | 'cancelled';

type CopyUi = Pick<Ui, 'account' | 'actions' | 'env' | 'pwa' | 'storage'>;
type CopyResult = SaveFileResult | 'savedHere' | 'waitForCopy';

/** Keep offline export available without treating a partial visit as the full record. */
export function copyScope({ account, storage }: Pick<CopyUi, 'account' | 'storage'>) {
  const status = storage.status.value;
  const wait = account.view.value.removalWait;
  if ((status === 'opening' || (wait === 'device' && status !== 'unavailable')) &&
    !storage.hasUnsavedChanges.value) return 'opening';
  return status === 'opening' || status === 'unavailable' || wait ? 'visit' : 'complete';
}

/** Export the current visit, including changes not yet on disk. A player switch cancels delivery. */
export async function exportSaveCopy(
  ui: CopyUi,
  now = new Date(),
  stillCurrent: () => boolean = () => true,
): Promise<CopyResult> {
  const { account, actions, env, pwa } = ui;
  const scope = copyScope(ui);
  if (scope === 'opening') return 'waitForCopy';
  const session = account.view.peek().session;
  const current = () => session === account.view.peek().session && stillCurrent();
  const blob = await actions.exportSave();
  if (!current()) return 'cancelled';
  const pad = (n: number) => String(n).padStart(2, '0');
  const day = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const result = await env.saveFile(blob, en.settings.progress.fileName(day), { share: pwa.isIos() }, current);
  if (!current() || result === 'cancelled') return 'cancelled';
  return scope === 'visit' ? 'savedHere' : 'saved';
}

/** Long enough for every browser to have read the blob before its URL is released. */
const REVOKE_AFTER_MS = 30_000;

export async function saveFile(
  blob: Blob,
  name: string,
  options: { readonly share: boolean },
  current: () => boolean = () => true,
): Promise<SaveFileResult> {
  if (options.share) {
    const file = new File([blob], name, { type: blob.type || 'application/json' });
    if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
        return 'saved';
      } catch (error) {
        // Closing the share sheet is a choice, not a problem. Anything else falls back to a download.
        if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled';
      }
    }
  }
  // A player can change while the native share sheet is open.
  if (!current()) return 'cancelled';
  download(blob, name);
  return 'saved';
}

function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.rel = 'noopener';
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), REVOKE_AFTER_MS);
}
