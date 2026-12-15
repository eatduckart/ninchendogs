import { describe, expect, it } from 'vitest';
import { MESHOPT_DECODER_URL, MESHOPT_DECODER_VERSION } from './loaders';

/** Node's file reader, reached without Node's global types (the app tsconfig is browser-only). */
const { readFileSync } = (
  globalThis as unknown as { process: { getBuiltinModule(id: 'node:fs'): { readFileSync(path: URL): Uint8Array<ArrayBuffer> } } }
).process.getBuiltinModule('node:fs');

describe('the self-hosted meshopt decoder', () => {
  it('is asked for by a URL that changes with its content', async () => {
    const bytes = readFileSync(new URL('../../public/decoders/meshopt_decoder.js', import.meta.url));
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    const hex = Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
    expect(hex.startsWith(MESHOPT_DECODER_VERSION)).toBe(true);
    expect(MESHOPT_DECODER_URL).toBe(`/decoders/meshopt_decoder.js?v=${MESHOPT_DECODER_VERSION}`);
  });
});
