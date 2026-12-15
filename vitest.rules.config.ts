import { defineConfig } from 'vitest/config';

/**
 * Firestore rules and Firebase config tests. They need the Firestore emulator, so they run only
 * through `npm run test:rules` (firebase emulators:exec) and never in the plain `npm test`.
 */
export default defineConfig({
  test: {
    include: ['tests/rules/**/*.test.ts'],
    environment: 'node',
    // Every file shares one emulator database; one file at a time keeps one file's
    // clearFirestore() from wiping data another file is still using.
    fileParallelism: false,
    testTimeout: 20000,
    hookTimeout: 30000,
  },
});
