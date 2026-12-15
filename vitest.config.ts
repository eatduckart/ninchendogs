import preact from '@preact/preset-vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [preact()],
  define: {
    __BUILD__: JSON.stringify({ sha: 'test', time: '1970-01-01T00:00:00.000Z', channel: 'test' }),
  },
  test: {
    include: ['src/**/*.test.{ts,tsx}', 'scripts/**/*.test.mjs'],
    environment: 'node',
    testTimeout: 20000,
  },
});
