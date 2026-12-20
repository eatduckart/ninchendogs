import { afterEach, describe, expect, it, vi } from 'vitest';
import { keepForOffline } from './offline';

class FakeCache {
  readonly entries = new Map<string, Response>();
  async match(url: string): Promise<Response | undefined> {
    return this.entries.get(url);
  }
  async put(url: string, response: Response): Promise<void> {
    this.entries.set(url, response);
  }
  async keys(): Promise<Request[]> {
    return [...this.entries.keys()].map((url) => new Request(url));
  }
  async delete(request: Request): Promise<boolean> {
    return this.entries.delete(request.url);
  }
}

function fakeCaches(): Map<string, FakeCache> {
  const opened = new Map<string, FakeCache>();
  vi.stubGlobal('caches', {
    open: async (name: string) => {
      if (!opened.has(name)) opened.set(name, new FakeCache());
      return opened.get(name);
    },
  });
  vi.stubGlobal('location', new URL('https://ninchendogs.com/'));
  return opened;
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('keepForOffline', () => {
  it('asks the active worker for whole tracks even before it controls a first visit', async () => {
    vi.stubEnv('PROD', true);
    const opened = fakeCaches();
    const postMessage = vi.fn();
    const fetch = vi.fn(async () => new Response('model'));
    vi.stubGlobal('fetch', fetch);
    vi.stubGlobal('navigator', { serviceWorker: {
      controller: null, ready: Promise.resolve({ active: { postMessage } }),
    } });
    await keepForOffline([
      '/audio/music/first.mp3?v=77', '/dogs/pack/model.glb', 'audio/music/next.mp3?v=88',
      'https://elsewhere.example/audio/track.mp3', '/audio/../__/auth/handler',
      'https://reader@ninchendogs.com/audio/track.mp3', 'https://[', '/assets/app.js',
    ]);
    expect(postMessage).toHaveBeenCalledExactlyOnceWith({
      type: 'CACHE_URLS',
      payload: { urlsToCache: [
        'https://ninchendogs.com/audio/music/first.mp3?v=77',
        'https://ninchendogs.com/audio/music/next.mp3?v=88',
      ] },
    });
    expect(fetch).toHaveBeenCalledExactlyOnceWith('https://ninchendogs.com/dogs/pack/model.glb');
    expect([...opened.keys()]).toEqual(['dogs-v1']);
  });

  it.each(['absent', 'blocked', 'inactive', 'switching', 'waiting'])(
    'can keep a whole track on the page if the worker is %s',
    async (state) => {
      vi.stubEnv('PROD', true);
      vi.useFakeTimers();
      const opened = fakeCaches();
      const fetch = vi.fn(async () => new Response('track'));
      vi.stubGlobal('fetch', fetch);
      const unavailable = () => { throw new Error('Worker unavailable'); };
      const ready = state === 'waiting'
        ? new Promise(() => undefined)
        : Promise.resolve({ active: state === 'inactive' ? null : { postMessage: unavailable } });
      vi.stubGlobal('navigator', {
        get serviceWorker() {
          if (state === 'blocked') unavailable();
          return state === 'absent' ? undefined : { ready };
        },
      });
      const pending = keepForOffline(['/audio/music/track.mp3?v=77']);
      await vi.advanceTimersByTimeAsync(15_000);
      await pending;
      expect(fetch).toHaveBeenCalledExactlyOnceWith('https://ninchendogs.com/audio/music/track.mp3?v=77');
      expect(opened.get('audio-v1')?.entries.size).toBe(1);
      expect(vi.getTimerCount()).toBe(0);
    },
  );

  it('leaves music alone on an offline return', async () => {
    vi.stubEnv('PROD', true);
    const opened = fakeCaches();
    const postMessage = vi.fn();
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    vi.stubGlobal('navigator', { onLine: false, serviceWorker: { ready: Promise.resolve({ active: { postMessage } }) } });
    await keepForOffline(['/audio/music/track.mp3']);
    expect(postMessage).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
    expect(opened.size).toBe(0);
  });

  it('keeps optional packs and whole music, leaving the decoder and sofa to install', async () => {
    const opened = fakeCaches();
    vi.stubGlobal('fetch', vi.fn(async () => new Response('bytes', { status: 200 })));
    await keepForOffline(['/dogs/pack/model.glb?v=1a2b', '/decoders/meshopt_decoder.js?v=9f', '/props/sofa.glb?v=2', '/audio/music/track.mp3?v=77']);
    expect([...opened.get('dogs-v1')!.entries.keys()]).toEqual(['https://ninchendogs.com/dogs/pack/model.glb?v=1a2b']);
    expect(opened.has('decoders-v1')).toBe(false);
    expect(opened.has('props-v1')).toBe(false);
    expect([...opened.get('audio-v1')!.entries.keys()]).toEqual(['https://ninchendogs.com/audio/music/track.mp3?v=77']);
  });

  it('asks for whole files, never byte ranges, so the cache can keep them', async () => {
    fakeCaches();
    const fetch = vi.fn(async (_url: string, init?: RequestInit) => new Response('x', { status: init?.headers ? 206 : 200 }));
    vi.stubGlobal('fetch', fetch);
    await keepForOffline(['/audio/music/track.mp3?v=77']);
    expect(fetch).toHaveBeenCalledExactlyOnceWith('https://ninchendogs.com/audio/music/track.mp3?v=77');
  });

  it('skips files already kept, other sites, other paths and failed answers', async () => {
    const opened = fakeCaches();
    const fetch = vi.fn(async (url: string) => new Response('x', { status: url.includes('absent') ? 404 : 200 }));
    vi.stubGlobal('fetch', fetch);
    await keepForOffline(['/dogs/pack/model.glb']);
    await keepForOffline(['/dogs/pack/model.glb', 'https://elsewhere.example/dogs/a.glb', '/assets/app.js', '/dogs/absent.glb']);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect([...opened.get('dogs-v1')!.entries.keys()]).toEqual(['https://ninchendogs.com/dogs/pack/model.glb']);
  });

  it('lets go of older versions of a file once the current one is kept', async () => {
    const opened = fakeCaches();
    vi.stubGlobal('fetch', vi.fn(async () => new Response('bytes', { status: 200 })));
    await keepForOffline(['/dogs/a/model.glb?v=old1', '/dogs/b/model.glb?v=keep']);
    await keepForOffline(['/dogs/a/model.glb?v=new2']);
    expect([...opened.get('dogs-v1')!.entries.keys()].sort()).toEqual([
      'https://ninchendogs.com/dogs/a/model.glb?v=new2',
      'https://ninchendogs.com/dogs/b/model.glb?v=keep',
    ]);
  });

  it('keeps the older version when the new one cannot be fetched yet', async () => {
    const opened = fakeCaches();
    vi.stubGlobal('fetch', vi.fn(async () => new Response('bytes', { status: 200 })));
    await keepForOffline(['/dogs/a/model.glb?v=old1']);
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new TypeError('offline');
    }));
    await keepForOffline(['/dogs/a/model.glb?v=new2']);
    expect([...opened.get('dogs-v1')!.entries.keys()]).toEqual(['https://ninchendogs.com/dogs/a/model.glb?v=old1']);
  });

  it('never rejects, offline or without Cache Storage', async () => {
    fakeCaches();
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new TypeError('offline');
    }));
    await expect(keepForOffline(['/dogs/pack/model.glb'])).resolves.toBeUndefined();
    vi.stubGlobal('caches', undefined);
    await expect(keepForOffline(['/dogs/pack/model.glb'])).resolves.toBeUndefined();
  });
});
