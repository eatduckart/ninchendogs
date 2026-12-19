import { MeshoptCompression } from '@babylonjs/core/Meshes/Compression/meshoptCompression';
import { Tools } from '@babylonjs/core/Misc/tools';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameViewError } from './errors';
import { MESHOPT_DECODER_URL, MESHOPT_DECODER_VERSION, MESHOPT_INTEGRITY, prepareModelDecoder } from './loaders';

/** Node's file reader, reached without Node's global types (the app tsconfig is browser-only). */
const { readFileSync } = (
  globalThis as unknown as { process: { getBuiltinModule(id: 'node:fs'): { readFileSync(path: URL): Uint8Array<ArrayBuffer> } } }
).process.getBuiltinModule('node:fs');

describe('the self-hosted meshopt decoder', () => {
  afterEach(() => {
    MeshoptCompression['_Default']?.dispose();
    MeshoptCompression['_Default'] = null;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('is asked for by a URL that changes with its content', async () => {
    const bytes = readFileSync(new URL('../../public/decoders/meshopt_decoder.js', import.meta.url));
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    const hex = Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
    expect(hex.startsWith(MESHOPT_DECODER_VERSION)).toBe(true);
    expect(MESHOPT_INTEGRITY).toBe(`sha256-${btoa(String.fromCharCode(...digest))}`);
    expect(MESHOPT_DECODER_URL).toBe(`/decoders/meshopt_decoder.js?v=${MESHOPT_DECODER_VERSION}`);
  });

  it('replaces a rejected Babylon initialization on retry and reuses a ready one', async () => {
    const fetch = vi.fn(async () => new Response('decoder'));
    vi.stubGlobal('fetch', fetch);
    vi.stubGlobal('MeshoptDecoder', { ready: Promise.resolve() });
    const start = vi.spyOn(Tools, 'LoadBabylonScriptAsync').mockRejectedValueOnce(new Error('Interrupted')).mockResolvedValue(undefined);
    const release = vi.spyOn(URL, 'revokeObjectURL');
    const signal = new AbortController().signal;
    await expect(prepareModelDecoder(signal)).rejects.toMatchObject({ kind: 'load-failed' });
    await prepareModelDecoder(signal);
    await prepareModelDecoder(signal);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(fetch).toHaveBeenCalledWith(MESHOPT_DECODER_URL, { signal, integrity: MESHOPT_INTEGRITY });
    expect(start).toHaveBeenCalledTimes(2);
    expect(release.mock.calls).toEqual(start.mock.calls);
    expect(MeshoptCompression.Configuration.decoder.url).toBe(MESHOPT_DECODER_URL);
  });

  it('cancels a pending initialization, keeping a later retry separate', async () => {
    vi.stubGlobal('fetch', async () => new Response('decoder'));
    vi.stubGlobal('MeshoptDecoder', { ready: Promise.resolve() });
    let finish!: () => void;
    const start = vi.spyOn(Tools, 'LoadBabylonScriptAsync')
      .mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }))
      .mockResolvedValue(undefined);
    const first = new AbortController();
    const pending = prepareModelDecoder(first.signal);
    await vi.waitFor(() => expect(start).toHaveBeenCalledOnce());
    first.abort(new GameViewError('timeout', 'Getting ready took longer this time.'));
    await expect(pending).rejects.toMatchObject({ kind: 'timeout' });
    await prepareModelDecoder(new AbortController().signal);
    finish();
    await prepareModelDecoder(new AbortController().signal);
    expect(start).toHaveBeenCalledTimes(2);
  });
});
