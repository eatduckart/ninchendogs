/**
 * Runs the bundle guard on dist/ after `vite build` (part of `npm run build`): the entry chunk
 * stays under the service worker's precache limit, is precached, and holds no Firebase.
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { checkBundle } from './bundle-guard.mjs';

const dist = fileURLToPath(new URL('../../dist/', import.meta.url));
const at = (file) => `${dist}${file}`;

if (!existsSync(at('.vite/manifest.json')) || !existsSync(at('sw.js'))) {
  console.error('Bundle check: dist/ has no build manifest or service worker yet; run vite build first.');
  process.exit(1);
}

const manifest = JSON.parse(readFileSync(at('.vite/manifest.json'), 'utf8'));
const sourcesOf = (file) => {
  if (!existsSync(at(`${file}.map`))) return [];
  return JSON.parse(readFileSync(at(`${file}.map`), 'utf8')).sources ?? [];
};

const problems = checkBundle({
  manifest,
  sizeOf: (file) => statSync(at(file)).size,
  sourcesOf,
  swText: readFileSync(at('sw.js'), 'utf8'),
});

if (problems.length > 0) {
  console.error('Bundle check: the startup bundle needs a look before it ships.');
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}
const entry = Object.values(manifest).find((record) => record.isEntry);
console.log(`Bundle check: the entry chunk (${statSync(at(entry.file)).size.toLocaleString('en-US')} bytes) is precached and holds no Firebase.`);
