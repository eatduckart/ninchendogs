import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import preact from '@preact/preset-vite';
import { defineConfig, normalizePath } from 'vite';
import { pwaPlugin } from './pwa.config.ts';

function gitSha(): string {
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    return 'unknown';
  }
}

/** Build identity shown in Settings and the dev panel. CI sets NINCHENDOGS_CHANNEL to live, next or preview. */
const build = {
  sha: process.env.GITHUB_SHA?.slice(0, 7) ?? gitSha(),
  time: new Date().toISOString(),
  channel: process.env.NINCHENDOGS_CHANNEL ?? (process.env.CI ? 'ci' : 'local'),
};

const ROOT = normalizePath(fileURLToPath(new URL('.', import.meta.url))).replace(/\/$/, '');

/**
 * The dev server listens on the network (to try the game on a phone), and it would otherwise serve
 * any file in the repo. The owner's private reference media, source art, gate and proof renders and
 * the docs (root notes included) are never served; Vite's own defaults (env files, keys, .git) stay in the list.
 */
const NEVER_SERVED = [
  '.env', '.env.*', '*.{crt,pem}', '**/.git/**',
  ...['references', 'assets-source', 'gates', 'artifacts', 'docs'].map((dir) => `${ROOT}/${dir}/**`),
  `${ROOT}/*.md`,
];

export default defineConfig({
  plugins: [preact(), pwaPlugin()],
  define: { __BUILD__: JSON.stringify(build) },
  server: { port: 5310, strictPort: true, host: true, fs: { deny: NEVER_SERVED } },
  preview: { port: 5311, strictPort: true, host: true },
  // The manifest (dist/.vite/manifest.json, never deployed or precached) lets the post-build
  // guard find the entry chunk and prove Firebase stays out of it.
  build: { target: 'es2022', sourcemap: true, chunkSizeWarningLimit: 3000, manifest: true },
});
