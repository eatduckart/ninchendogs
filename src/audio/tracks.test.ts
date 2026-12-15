import { describe, expect, it } from 'vitest';
import { DAYPARTS, musicUrl } from './daypart';

interface ReceiptEntry {
  readonly path: string;
  readonly daypart: string;
  readonly source: string;
  readonly sha256: string;
  readonly bytes: number;
}

/**
 * Node's file reader, reached without Node's global types: the app tsconfig is browser-only,
 * and pulling those types in would change how every other module typechecks.
 */
const { readFileSync } = (
  globalThis as unknown as { process: { getBuiltinModule(id: 'node:fs'): { readFileSync(path: URL): Uint8Array<ArrayBuffer> } } }
).process.getBuiltinModule('node:fs');

const publicDir = new URL('../../public/', import.meta.url);
const receipt = JSON.parse(new TextDecoder().decode(readFileSync(new URL('audio/RECEIPT.json', publicDir)))) as {
  files: ReceiptEntry[];
};

function entryFor(daypart: string): ReceiptEntry {
  const entry = receipt.files.find((file) => file.daypart === daypart);
  if (!entry) throw new Error(`No receipt entry for the ${daypart} track`);
  return entry;
}

async function sha256(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

describe('daypart music', () => {
  it('has a receipt entry for every daypart and nothing else', () => {
    expect(receipt.files.map((file) => file.daypart).sort()).toEqual([...DAYPARTS].sort());
  });

  it.each(DAYPARTS)('serves the %s track byte for byte as received', async (daypart) => {
    const entry = entryFor(daypart);
    const [served, query] = musicUrl(daypart, '/').slice(1).split('?');
    expect(`audio/${entry.path}`).toBe(served);
    // The URL changes whenever the file does: the host and the service worker keep it for good.
    expect(query).toBe(`v=${entry.sha256.slice(0, 12)}`);
    expect(entry.source).toMatch(/^game\/public\/audio\/home-again-[a-z]+\.mp3$/);
    const bytes = readFileSync(new URL(served, publicDir));
    expect(bytes.length).toBe(entry.bytes);
    expect(await sha256(bytes)).toBe(entry.sha256);
  });
});
