/**
 * "Save a copy": the export file, which needs no server, and reading it back. The file is the
 * save plus a small header, so a stray JSON file is never mistaken for a save copy.
 */
import { hasExactKeys, isPlainRecord, isoTime, parseSave } from './schema';
import { SAVE_SCHEMA, type SaveV1 } from './types';

export const EXPORT_APP = 'ninchendogs';

export interface SaveExport {
  readonly app: typeof EXPORT_APP;
  readonly schema: typeof SAVE_SCHEMA;
  /** ISO time the copy was made; informational. */
  readonly exportedAt: string;
  readonly save: SaveV1;
}

const EXPORT_KEYS = ['app', 'schema', 'exportedAt', 'save'] as const;
/** A save is a few kilobytes; text far larger than this is not a save copy. */
const MAX_IMPORT_CHARS = 2_000_000;

export function exportText(save: SaveV1, now: number): string {
  const file: SaveExport = { app: EXPORT_APP, schema: SAVE_SCHEMA, exportedAt: isoTime(now), save };
  return `${JSON.stringify(file, null, 2)}\n`;
}

/** The save inside an export file, or null when the text is not a copy this build can read. Never throws. */
export function parseExportText(text: string): SaveV1 | null {
  if (text.length > MAX_IMPORT_CHARS) return null;
  let file: unknown;
  try {
    // Some editors add a byte-order mark when a file is saved again.
    file = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    return null;
  }
  if (!isPlainRecord(file) || !hasExactKeys(file, EXPORT_KEYS)) return null;
  if (file.app !== EXPORT_APP || file.schema !== SAVE_SCHEMA || typeof file.exportedAt !== 'string') return null;
  return parseSave(file.save);
}
