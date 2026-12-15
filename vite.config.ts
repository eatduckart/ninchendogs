import { execSync } from 'node:child_process';
import preact from '@preact/preset-vite';
import { defineConfig } from 'vite';
import { pwaPlugin } from './pwa.config';

function gitSha(): string {
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    return 'unknown';
  }
}

/** Build identity shown in Settings and the dev panel. CI sets NINCHENDOGS_CHANNEL to live or preview. */
const build = {
  sha: process.env.GITHUB_SHA?.slice(0, 7) ?? gitSha(),
  time: new Date().toISOString(),
  channel: process.env.NINCHENDOGS_CHANNEL ?? (process.env.CI ? 'ci' : 'local'),
};

export default defineConfig({
  plugins: [preact(), pwaPlugin()],
  define: { __BUILD__: JSON.stringify(build) },
  server: { port: 5310, strictPort: true, host: true },
  preview: { port: 5311, strictPort: true, host: true },
  build: { target: 'es2022', sourcemap: true, chunkSizeWarningLimit: 3000 },
});
