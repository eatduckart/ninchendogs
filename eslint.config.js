import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default defineConfig([
  {
    ignores: [
      'dist/**', 'dev-dist/**', 'coverage/**', 'playwright-report/**', 'test-results/**',
      'public/**', 'assets-source/**', 'references/**', 'artifacts/**',
      // Review-gate pages (one-off artifacts for the owner), not game code.
      'gates/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: { globals: { ...globals.browser } },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      '@typescript-eslint/consistent-type-imports': 'error',
    },
  },
  {
    // Firebase is a lazy chunk: the entry chunk must stay under the service worker's 2 MiB
    // precache limit (scripts/build/check-dist.mjs checks the built bundle too).
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/account/firebase.ts'],
    rules: {
      'no-restricted-imports': ['error', {
        patterns: [{
          regex: '^@?firebase(/|$)',
          message: 'Firebase loads only through src/account/firebase.ts (a lazy chunk, reached by a dynamic import).',
        }],
      }],
    },
  },
  {
    files: ['scripts/**/*.{js,mjs}', '*.config.{js,ts}', 'e2e/**', 'tests/**'],
    languageOptions: { globals: { ...globals.node } },
  },
]);
