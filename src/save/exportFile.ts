/**
 * "Save a copy": the export file, which needs no server, and reading it back. The file is the
 * save plus a small header, so a stray JSON file is never mistaken for a save copy.
 */
import { hasExactKeys, isPlainRecord, isoTime, parseSave } from './schema';
import type { Save } from './types';
import { wireSave } from './wallet';

export const EXPORT_APP = 'ninchendogs';

export interface SaveExport {
  readonly app: typeof EXPORT_APP;
  readonly schema: Save['schema'];
  /** ISO time the copy was made; informational. */
  readonly exportedAt: string;
  readonly save: Save;
}

const EXPORT_KEYS = ['app', 'schema', 'exportedAt', 'save'] as const;
/** A save is a few kilobytes; text far larger than this is not a save copy. */
const MAX_IMPORT_CHARS = 2_000_000;

export function exportText(save: Save, now: number): string {
  const copy = wireSave(save);
  const file: SaveExport = { app: EXPORT_APP, schema: copy.schema, exportedAt: isoTime(now), save: copy };
  return `${JSON.stringify(file, null, 2)}\n`;
}

/** The save inside an export file, or null when the text is not a copy this build can read. Never throws. */
export function parseExportText(text: string): Save | null {
  if (text.length > MAX_IMPORT_CHARS) return null;
  let file: unknown;
  try {
    // Some editors add a byte-order mark when a file is saved again.
    file = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    return null;
  }
  if (!isPlainRecord(file) || !hasExactKeys(file, EXPORT_KEYS)) return null;
  if (file.app !== EXPORT_APP || typeof file.exportedAt !== 'string') return null;
  const save = parseSave(file.save);
  return save && file.schema === save.schema ? save : null;
}
