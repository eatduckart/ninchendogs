/**
 * The site a night case visits: one built bundle on a port of its own, with the headers Hosting
 * sends (firebase.json). A case can slow it, hold a file part way, go offline, or put another
 * bundle in its place. All of it happens here and not in the browser, so the page and its
 * service worker meet the same connection, in every engine.
 */
import { createReadStream, readFileSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { gzipSync } from 'node:zlib';

const TYPES: Readonly<Record<string, string>> = {
  '.css': 'text/css; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.m4a': 'audio/mp4',
  '.mp3': 'audio/mpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.wasm': 'application/wasm',
  '.webmanifest': 'application/manifest+json',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};
/** Sent small, as Hosting does. */
const TEXT = new Set(['.css', '.html', '.js', '.json', '.svg', '.txt', '.webmanifest']);
/** Kept for good, because each address carries its own version. */
const VERSIONED = /^\/(assets|dogs|audio|decoders)\/|^\/props\/sofa\.glb$/;
/** How often a slow connection hands out its next share. */
const SLICE_MS = 50;

export interface Hold {
  /** Resolves once the page has asked for a file this holds. */
  readonly asked: Promise<void>;
  /** Lets every held file arrive, and holds nothing more. */
  release(): void;
}

export interface Site {
  readonly url: string;
  /** Serves another bundle from here on, as a deploy does. */
  serve(bundle: string): void;
  /** Bytes a second for everything together, or null for no limit. */
  limit(bytesPerSecond: number | null): void;
  /** Files whose path matches arrive up to `bytes`, and then nothing more comes. */
  hold(path: RegExp, bytes: number): Hold;
  /** No network: every connection closes and no new one opens. */
  goOffline(): Promise<void>;
  goOnline(): Promise<void>;
}

interface Sending {
  readonly res: ServerResponse;
  readonly body: Buffer;
  at: number;
  /** Where to stop until the hold is released. */
  until: number;
}

export async function openSite(port: number, first: string): Promise<Site & { close(): Promise<void> }> {
  let bundle = first;
  let rate: number | null = null;
  let server: Server | null = null;
  const sending = new Set<Sending>();
  const holds = new Set<{ path: RegExp; bytes: number; asked: () => void; held: Set<Sending> }>();

  /** Moves every reply along by its share of `budget` bytes. */
  function handOut(budget: number): void {
    const ready = [...sending].filter((s) => s.at < s.until);
    for (const s of ready) {
      const end = Math.min(s.until, s.at + Math.max(1, Math.floor(budget / ready.length)));
      s.res.write(s.body.subarray(s.at, end));
      s.at = end;
      if (end < s.body.length) continue;
      sending.delete(s);
      s.res.end();
    }
  }
  const slices = setInterval(() => {
    if (rate !== null) handOut((rate * SLICE_MS) / 1000);
  }, SLICE_MS);

  function answer(req: IncomingMessage, res: ServerResponse): void {
    const { pathname } = new URL(req.url ?? '/', 'http://site');
    const file = join(bundle, normalize(decodeURIComponent(pathname === '/' ? '/index.html' : pathname)));
    const type = extname(file);
    // Build notes stay out of a deploy, and nothing outside the bundle is served.
    if (!file.startsWith(bundle + sep) || pathname.includes('/.') || !statSync(file, { throwIfNoEntry: false })?.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not here.');
      return;
    }
    const headers: Record<string, string | number> = {
      'Content-Type': TYPES[type] ?? 'application/octet-stream',
      'Cache-Control': VERSIONED.test(pathname) ? 'public, max-age=31536000, immutable' : 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
    };
    const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '');
    if (range) {
      const { size } = statSync(file);
      const start = Number(range[1]);
      const end = Math.min(size - 1, range[2] ? Number(range[2]) : size - 1);
      if (start > end) {
        res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end();
        return;
      }
      res.writeHead(206, { ...headers, 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': end - start + 1 });
      createReadStream(file, { start, end }).pipe(res);
      return;
    }
    let body: Buffer = readFileSync(file);
    if (TEXT.has(type) && /\bgzip\b/.test(String(req.headers['accept-encoding'] ?? ''))) {
      body = gzipSync(body);
      headers['Content-Encoding'] = 'gzip';
      headers.Vary = 'Accept-Encoding';
    }
    res.writeHead(200, { ...headers, 'Accept-Ranges': 'bytes', 'Content-Length': body.length });
    const reply: Sending = { res, body, at: 0, until: body.length };
    for (const hold of holds) {
      if (!hold.path.test(pathname)) continue;
      reply.until = Math.min(reply.until, hold.bytes);
      hold.held.add(reply);
      hold.asked();
    }
    res.on('close', () => sending.delete(reply));
    sending.add(reply);
    if (rate === null) handOut(Infinity);
  }

  const goOnline = (): Promise<void> => new Promise((resolve, reject) => {
    if (server) return resolve();
    const next = createServer(answer);
    next.once('error', reject);
    next.listen(port, '127.0.0.1', () => {
      server = next;
      resolve();
    });
  });
  const goOffline = (): Promise<void> => new Promise((resolve) => {
    if (!server) return resolve();
    server.close(() => resolve());
    server.closeAllConnections();
    server = null;
  });
  await goOnline();

  return {
    url: `http://127.0.0.1:${port}`,
    serve(next) {
      bundle = next;
    },
    limit(bytesPerSecond) {
      rate = bytesPerSecond;
      if (rate === null) handOut(Infinity);
    },
    hold(path, bytes) {
      let asked!: () => void;
      const seen = new Promise<void>((resolve) => { asked = resolve; });
      const hold = { path, bytes, asked, held: new Set<Sending>() };
      holds.add(hold);
      return {
        asked: seen,
        release() {
          holds.delete(hold);
          for (const reply of hold.held) reply.until = reply.body.length;
          if (rate === null) handOut(Infinity);
        },
      };
    },
    goOffline,
    goOnline,
    async close() {
      clearInterval(slices);
      await goOffline();
    },
  };
}
