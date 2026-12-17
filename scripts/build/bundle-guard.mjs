/**
 * The post-build bundle guard (pure; check-dist.mjs feeds it the real dist/). The entry chunk
 * and everything it imports statically must fit the service worker's precache, or Workbox
 * leaves them out with only a warning and the game no longer starts offline. Firebase in
 * particular must stay a lazy chunk (src/account/firebase.ts, reached by a dynamic import).
 */

/** Workbox's own per-file precache limit (maximumFileSizeToCacheInBytes), which pwa.config.ts leaves as it is. */
export const WORKBOX_PRECACHE_LIMIT = 2 * 1024 * 1024;

export const DEFAULT_LIMITS = {
  precacheBytes: WORKBOX_PRECACHE_LIMIT,
  /** A margin under the precache limit, so the guard speaks up before offline play is at stake. */
  entryBudgetBytes: 1_950_000,
};

/** The only module allowed to import Firebase; it must be a dynamic entry. */
export const FIREBASE_MODULE = 'src/account/firebase.ts';

const FIREBASE_SOURCE = /node_modules\/(@firebase|firebase)\//;

const bytes = (n) => n.toLocaleString('en-US');

/** The entry record and every manifest key it imports statically, followed recursively. */
function staticClosure(manifest, entryKey) {
  const seen = new Set();
  const visit = (key) => {
    if (seen.has(key) || !manifest[key]) return;
    seen.add(key);
    for (const next of manifest[key].imports ?? []) visit(next);
  };
  visit(entryKey);
  return seen;
}

/**
 * Problems with the entry chunk, as gentle sentences; an empty list when all is well.
 *
 * @param {object} o
 * @param {Record<string, { file: string, isEntry?: boolean, isDynamicEntry?: boolean, imports?: string[], css?: string[] }>} o.manifest  Vite's build manifest
 * @param {(file: string) => number} o.sizeOf  bytes of a file in dist/
 * @param {(file: string) => readonly string[]} o.sourcesOf  the sources listed in a file's source map
 * @param {string} o.swText  dist/sw.js, which carries the precache manifest
 * @param {{ precacheBytes: number, entryBudgetBytes: number }} [o.limits]
 * @returns {string[]}
 */
export function checkBundle({ manifest, sizeOf, sourcesOf, swText, limits = DEFAULT_LIMITS }) {
  const problems = [];
  const entryKey = Object.keys(manifest).find((key) => manifest[key].isEntry && key === 'index.html')
    ?? Object.keys(manifest).find((key) => manifest[key].isEntry);
  if (!entryKey) return ['The build manifest names no entry chunk, so the bundle could not be checked.'];

  const closure = staticClosure(manifest, entryKey);
  const entryFile = manifest[entryKey].file;
  const files = [...closure].flatMap((key) => [manifest[key].file, ...(manifest[key].css ?? [])]);

  for (const file of new Set(files)) {
    const size = sizeOf(file);
    if (size > limits.precacheBytes) {
      problems.push(`${file} is ${bytes(size)} bytes, over the service worker's ${bytes(limits.precacheBytes)}-byte precache limit, so it would not be kept for offline play.`);
    }
    if (!swText.includes(file)) {
      problems.push(`${file} loads at startup but is not in the service worker's precache, so the game would not start offline.`);
    }
    if (file.endsWith('.js') && sourcesOf(file).some((source) => FIREBASE_SOURCE.test(source))) {
      problems.push(`${file} loads at startup and contains Firebase; Firebase belongs in its own lazy chunk (${FIREBASE_MODULE}).`);
    }
  }

  const entrySize = sizeOf(entryFile);
  if (entrySize > limits.entryBudgetBytes && entrySize <= limits.precacheBytes) {
    problems.push(`The entry chunk ${entryFile} is ${bytes(entrySize)} bytes, past the ${bytes(limits.entryBudgetBytes)}-byte budget that keeps it clear of the precache limit.`);
  }

  const firebase = manifest[FIREBASE_MODULE];
  if (!firebase) {
    problems.push(`${FIREBASE_MODULE} is not in the build manifest, so the lazy Firebase chunk could not be found.`);
  } else {
    if (!firebase.isDynamicEntry) problems.push(`${FIREBASE_MODULE} is not loaded lazily (it is not a dynamic entry).`);
    if (closure.has(FIREBASE_MODULE)) problems.push(`${FIREBASE_MODULE} is imported statically from the entry chunk; it must only be reached by a dynamic import.`);
  }
  return problems;
}
