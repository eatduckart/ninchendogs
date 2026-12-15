import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameViewError } from './errors';
import { fetchModelBytes } from './loadModel';

const glb = (size: number): Uint8Array => {
  const bytes = new Uint8Array(size);
  bytes.set([0x67, 0x6c, 0x54, 0x46]);
  return bytes;
};

function respondWith(body: Uint8Array, init: ResponseInit = {}, chunk = 4096): void {
  vi.stubGlobal('fetch', vi.fn(async (_url: string, options: RequestInit) => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        for (let i = 0; i < body.byteLength; i += chunk) controller.enqueue(body.slice(i, i + chunk));
        controller.close();
      },
    });
    if (options.signal?.aborted) throw new DOMException('aborted', 'AbortError');
    return new Response(stream, init);
  }));
}

const kindOf = async (promise: Promise<unknown>): Promise<string> => {
  try {
    await promise;
    return 'resolved';
  } catch (error) {
    return error instanceof GameViewError ? error.kind : 'untyped';
  }
};

describe('fetching a model', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('reports byte progress against the pack size and returns the whole file', async () => {
    respondWith(glb(10_000));
    const seen: number[] = [];
    const bytes = await fetchModelBytes('/dogs/a/model.glb', {
      signal: new AbortController().signal,
      expectedBytes: 10_000,
      onBytes: (loaded, total) => seen.push(loaded / total),
    });
    expect(bytes.byteLength).toBe(10_000);
    expect(seen.at(-1)).toBe(1);
    expect(seen).toEqual([...seen].sort((a, b) => a - b));
  });

  it('fails typed when the server answers with an error or with a page instead of a model', async () => {
    respondWith(glb(100), { status: 404 });
    expect(await kindOf(fetchModelBytes('/x.glb', { signal: new AbortController().signal, expectedBytes: 100 }))).toBe('load-failed');
    respondWith(new TextEncoder().encode('<!doctype html><title>home</title>'));
    expect(await kindOf(fetchModelBytes('/x.glb', { signal: new AbortController().signal, expectedBytes: 100 }))).toBe('load-failed');
  });

  it('carries the reason it was cancelled for', async () => {
    respondWith(glb(100));
    const controller = new AbortController();
    controller.abort(new GameViewError('timeout', 'too slow'));
    expect(await kindOf(fetchModelBytes('/x.glb', { signal: controller.signal, expectedBytes: 100 }))).toBe('timeout');
    const plain = new AbortController();
    plain.abort();
    expect(await kindOf(fetchModelBytes('/x.glb', { signal: plain.signal, expectedBytes: 100 }))).toBe('aborted');
  });
});
