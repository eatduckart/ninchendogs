import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import type { Scene } from '@babylonjs/core/scene';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameViewError } from './errors';
import { fetchModelBytes, loadModelContainer } from './loadModel';

vi.mock('@babylonjs/core/Loading/sceneLoader', () => ({ LoadAssetContainerAsync: vi.fn() }));

const glb = (size: number): Uint8Array => {
  const bytes = new Uint8Array(size);
  bytes.set([0x67, 0x6c, 0x54, 0x46, 2, 0, 0, 0]);
  new DataView(bytes.buffer).setUint32(8, size, true);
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

describe('preparing a model', () => {
  afterEach(() => vi.mocked(LoadAssetContainerAsync).mockReset());

  it('ends on timeout, lets a fresh attempt finish and disposes only the late container', async () => {
    const scene = { isDisposed: false } as Scene;
    const late = { dispose: vi.fn() } as unknown as AssetContainer;
    const fresh = { dispose: vi.fn() } as unknown as AssetContainer;
    let finish!: (container: AssetContainer) => void;
    vi.mocked(LoadAssetContainerAsync)
      .mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }))
      .mockResolvedValueOnce(fresh);
    const first = new AbortController();
    const loading = loadModelContainer(scene, glb(16), first.signal);
    first.abort(new GameViewError('timeout', 'Getting ready took longer this time.'));
    expect(await kindOf(loading)).toBe('timeout');
    expect(await loadModelContainer(scene, glb(16), new AbortController().signal)).toBe(fresh);
    finish(late);
    await Promise.resolve();
    expect(late.dispose).toHaveBeenCalledOnce();
    expect(fresh.dispose).not.toHaveBeenCalled();
  });

  it('observes a parser rejection even after a different download has cancelled the view', async () => {
    const controller = new AbortController();
    let rejectLate!: () => void;
    vi.mocked(LoadAssetContainerAsync).mockReturnValue(new Promise((_, reject) => { rejectLate = reject; }));
    const loading = loadModelContainer({} as Scene, glb(16), controller.signal);
    controller.abort(new GameViewError('load-failed', 'A file is not ready.'));
    expect(await kindOf(loading)).toBe('load-failed');
    rejectLate();
  });
});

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

  it('uses decoded GLB length with compressed transfers and allows captures without size records', async () => {
    respondWith(glb(240), { headers: { 'Content-Length': '90' } });
    const result = await fetchModelBytes('/model.glb', { signal: new AbortController().signal });
    expect(result).toEqual(glb(240));
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('reads one complete copy of a short stream using the same version and signal', async () => {
    const body = glb(40_000);
    const url = '/model.glb?v=123';
    const signal = new AbortController().signal;
    const progress: number[] = [];
    const request = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(body.slice(0, 16_112), { headers: { 'Content-Length': '40000' } }))
      .mockResolvedValueOnce(new Response(body.slice()));
    vi.stubGlobal('fetch', request);
    const result = await fetchModelBytes(url, {
      signal, expectedBytes: body.byteLength, onBytes: (n) => progress.push(n),
    });
    expect(result).toEqual(body);
    expect(request.mock.calls).toEqual([[url, { signal }], [url, { signal, cache: 'reload' }]]);
    expect(progress).toEqual([16_112, 40_000]);
  });

  it('stops after a second short response or a different replacement', async () => {
    for (const answer of [glb(100).slice(0, 12), glb(80), new Uint8Array(100)]) {
      const request = vi.fn<typeof fetch>()
        .mockResolvedValueOnce(new Response(glb(100).slice(0, 40)))
        .mockResolvedValueOnce(new Response(answer.slice()));
      vi.stubGlobal('fetch', request);
      await expect(fetchModelBytes('/model.glb', {
        signal: new AbortController().signal, expectedBytes: 100,
      })).rejects.toMatchObject({ kind: 'load-failed' });
      expect(request).toHaveBeenCalledTimes(2);
    }
  });

  it('only retries a complete header for the requested file on a whole-file response', async () => {
    const wrongVersion = glb(100);
    wrongVersion[4] = 1;
    for (const body of [glb(100).slice(0, 11), glb(90).slice(0, 40), glb(90), new Uint8Array([...glb(80), 0]), wrongVersion]) {
      respondWith(body);
      expect(await kindOf(fetchModelBytes('/model.glb', {
        signal: new AbortController().signal, expectedBytes: 100,
      }))).toBe('load-failed');
      expect(fetch).toHaveBeenCalledTimes(1);
    }
    respondWith(glb(100).slice(0, 40), { status: 206 });
    expect(await kindOf(fetchModelBytes('/model.glb', {
      signal: new AbortController().signal, expectedBytes: 100,
    }))).toBe('load-failed');
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('honors the original deadline during a short read and during a replacement', async () => {
    const reason = new GameViewError('timeout', 'The home needs a little more time.');
    const first = new AbortController();
    respondWith(glb(100).slice(0, 40));
    await expect(fetchModelBytes('/model.glb', {
      signal: first.signal, expectedBytes: 100, onBytes: () => first.abort(reason),
    })).rejects.toBe(reason);
    expect(fetch).toHaveBeenCalledTimes(1);

    const second = new AbortController();
    const request = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(glb(100).slice(0, 40)))
      .mockImplementationOnce(async () => {
        second.abort(reason);
        return new Response(glb(100).slice());
      });
    vi.stubGlobal('fetch', request);
    await expect(fetchModelBytes('/model.glb', { signal: second.signal, expectedBytes: 100 })).rejects.toBe(reason);
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('keeps a cancellation requested from the final progress callback', async () => {
    for (const streamed of [true, false]) {
      const controller = new AbortController();
      const reason = new GameViewError('timeout', 'The home needs a little more time.');
      const whole = new Response(glb(100).slice());
      const request = vi.fn<typeof fetch>();
      if (streamed) request.mockResolvedValueOnce(new Response(glb(100).slice(0, 40)));
      else Object.defineProperty(whole, 'body', { value: null });
      request.mockResolvedValueOnce(whole);
      vi.stubGlobal('fetch', request);
      await expect(fetchModelBytes('/model.glb', {
        signal: controller.signal, expectedBytes: 100,
        onBytes: (loaded) => { if (loaded === 100) controller.abort(reason); },
      })).rejects.toBe(reason);
      expect(request).toHaveBeenCalledTimes(streamed ? 2 : 1);
    }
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
