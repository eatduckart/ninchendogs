import { describe, expect, it } from 'vitest';
import { applyEvents } from './apply';
import { EXPORT_APP, exportText, parseExportText } from './exportFile';
import { canonicalJson, emptySave } from './schema';
import { SAVE_SCHEMA } from './types';

const save = applyEvents(emptySave('device-a', 'build-1', 1_000), [{ kind: 'care', dog: 'dog-a', what: 'meal' }], 2_000);

describe('export file', () => {
  it('carries a small header and reads back to the same save', () => {
    const text = exportText(save, Date.UTC(2026, 11, 15));
    const file = JSON.parse(text) as Record<string, unknown>;
    expect(file.app).toBe(EXPORT_APP);
    expect(file.schema).toBe(SAVE_SCHEMA);
    expect(file.exportedAt).toBe('2026-12-15T00:00:00.000Z');
    expect(canonicalJson(parseExportText(text)!)).toBe(canonicalJson(save));
  });

  it('still reads a copy that an editor saved with a byte-order mark', () => {
    expect(parseExportText(`\uFEFF${exportText(save, 0)}`)).not.toBeNull();
  });

  it('refuses text that is not a save copy this build can read', () => {
    const file = JSON.parse(exportText(save, 0)) as Record<string, unknown>;
    const variants: unknown[] = [
      { ...file, app: 'another-game' },
      { ...file, schema: SAVE_SCHEMA + 1 },
      { ...file, schema: 3, save: { ...save, schema: 3 } },
      { ...file, exportedAt: 5 },
      { ...file, extra: true },
      { app: EXPORT_APP, schema: SAVE_SCHEMA, exportedAt: 'now' },
      { ...file, save: { ...(file.save as object), rev: -1 } },
      file.save,
    ];
    for (const variant of variants) expect(parseExportText(JSON.stringify(variant))).toBeNull();
    expect(parseExportText('not json at all')).toBeNull();
    expect(parseExportText('')).toBeNull();
    expect(parseExportText(' '.repeat(2_000_001))).toBeNull();
  });
});
