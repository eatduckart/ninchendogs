/**
 * Puts a save copy in the player's hands. On an iPhone a download from a Home Screen app
 * has nowhere visible to land, so the share sheet ("Save to Files") is offered first;
 * everywhere else, and whenever sharing is unavailable, the file downloads.
 */
export type SaveFileResult = 'saved' | 'cancelled';

/** Long enough for every browser to have read the blob before its URL is released. */
const REVOKE_AFTER_MS = 30_000;

export async function saveFile(blob: Blob, name: string, options: { readonly share: boolean }): Promise<SaveFileResult> {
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
