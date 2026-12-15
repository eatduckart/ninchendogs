import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const repo = fileURLToPath(new URL('../../../', import.meta.url));

/**
 * The developer model viewer. It serves the game's public/ folder, so it loads exactly the files
 * players download. run.mjs starts it and drives it with Playwright.
 */
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  publicDir: `${repo}public`,
  // Its own dependency cache, so it never makes the game's dev server re-optimise.
  cacheDir: `${repo}node_modules/.vite-dog-viewer`,
  server: { port: 5340, strictPort: true, host: '127.0.0.1', fs: { allow: [repo] } },
  logLevel: 'warn',
  clearScreen: false,
});
