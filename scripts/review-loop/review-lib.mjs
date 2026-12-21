// review-lib.mjs: the pure helpers of the review loop, shared with selftest.sh.
// Every input is a file path (no stdin), every answer is printed on stdout.
//
//   node review-lib.mjs match <list-file> <paths-file>
//       Prints the paths that match the list. Exit 0 when one matches, 1 when none, 2 on error.
//   node review-lib.mjs render <agy-envelope> <comment-out> <sha> <marker> <title> <model>
//       Prints done:<verdict>:<blocking> after writing the comment, or attempt:<why>.
//       <marker> is the first-line prefix without head=, for example "REVIEW second" or
//       "REVIEW primary|by=gemini" (text after | is added at the end of the first line).
//   node review-lib.mjs screen <comment-in> <names-file> <watchlist-file> <comment-out>
//       Prints clear or screened:<sentences>; writes what may be posted to <comment-out>.
//   node review-lib.mjs quota <usage-json> <min-5h> <min-week>
//       Prints the remaining fractions. Exit 0 above the floor, 1 under it, 2 when unreadable.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const read = (file) => fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '').replace(/\r/g, '');
const lines = (file) => read(file).split('\n').map((l) => l.replace(/#.*$/, '').trim()).filter(Boolean);

/** One list entry as a test: a trailing / is a folder prefix, * and **\/ are globs, else exact. */
export function entryTest(entry) {
  if (entry.includes('*')) {
    let re = '';
    for (let i = 0; i < entry.length; i += 1) {
      const c = entry[i];
      if (c === '*' && entry[i + 1] === '*') {
        if (entry[i + 2] === '/') { re += '(?:.*/)?'; i += 2; } else { re += '.*'; i += 1; }
      } else if (c === '*') re += '[^/]*';
      else re += c.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
    }
    const rx = new RegExp(`^${re}$`);
    return (p) => rx.test(p);
  }
  if (entry.endsWith('/')) return (p) => p.startsWith(entry);
  return (p) => p === entry;
}

export function matchPaths(entries, paths) {
  const tests = entries.map(entryTest);
  return paths.filter((p) => tests.some((t) => t(p)));
}

/** Lower-case words, splitting identifiers at case changes, digits and separators. */
export function words(text) {
  return String(text)
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/([a-zA-Z])(\d)/g, '$1 $2')
    .replace(/(\d)([a-zA-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z\d]+/)
    .filter(Boolean);
}

const containsRun = (hay, needle) =>
  needle.length > 0 && hay.some((_, s) => needle.every((w, o) => hay[s + o] === w));

/** Sentences: split at line breaks, table cells and sentence ends. */
export const sentences = (text) => String(text).split(/\n+|\s*\|\s*|(?<=[.!?;])\s+/).filter((s) => s.trim());

/** A pack folder in a path (src/dogs/<id>/, public/dogs/<id>/) is a file location, not a name. */
export const withoutPackFolders = (s) => String(s).replace(/\bdogs\/[A-Za-z0-9_-]+\//g, 'dogs/pack/');

/** The sentences that hold both a roster name and a watchlist word. */
export function screenHits(text, names, watch) {
  const nameRuns = names.map(words).filter((r) => r.length);
  const watchRuns = watch.map(words).filter((r) => r.length);
  return sentences(text).filter((s) => {
    const w = words(withoutPackFolders(s));
    return nameRuns.some((r) => containsRun(w, r)) && watchRuns.some((r) => containsRun(w, r));
  });
}

export const NEUTRAL = 'The full text of this review is kept in the local log on the reviewer\'s PC, where the owner can read it.';

export function screen(comment, names, watch) {
  const hits = screenHits(comment, names, watch);
  if (hits.length === 0) return { posted: comment, hits };
  const first = comment.split('\n')[0];
  return { posted: `${first}\n\n${NEUTRAL}\n`, hits };
}

/** The comment for one verdict envelope, or { attempt } when the run gave no usable verdict. */
export function render(envelopeText, sha, marker, title, model) {
  let env;
  try { env = JSON.parse(envelopeText.replace(/^\uFEFF/, '')); } catch { return { attempt: 'unparsed' }; }
  if (!env || env.status !== 'SUCCESS') return { attempt: `status-${String((env && env.status) || 'none')}` };
  let v = env.structured_output;
  if (!v && env.response) { try { v = JSON.parse(env.response); } catch { v = null; } }
  if (!v || typeof v !== 'object') return { attempt: 'no-structured-output' };
  let verdict = v.verdict;
  if (verdict !== 'pass' && verdict !== 'changes') return { attempt: 'unexpected-verdict' };
  const clean = (s) => String(s == null ? '' : s).replace(/@/g, '(at)').replace(/\r/g, '');
  const cell = (s) => clean(s).replace(/\|/g, '/').replace(/\n+/g, ' ');
  const list = (x) => (Array.isArray(x) ? x : []);
  const blocking = list(v.blocking); const other = list(v.non_blocking);
  const tests = list(v.tests_to_add); const unv = list(v.not_verified);
  const scr = v.screening && typeof v.screening === 'object' ? v.screening : {};
  if (blocking.length > 0 || scr.result === 'flag' || list(scr.items).some((i) => i && i.result === 'flag')) verdict = 'changes';
  const [prefix, suffix] = String(marker).split('|');
  const L = [];
  L.push(`${prefix} head=${sha} verdict=${verdict}${suffix ? ` ${suffix}` : ''}`, '');
  L.push(`**${title}** (automated, read-only, ${cell(model)}) of \`${sha.slice(0, 10)}\`: **${verdict}**`, '');
  L.push(clean(v.summary), '');
  L.push(`### Blocking (${blocking.length})`);
  if (blocking.length === 0) L.push('None.');
  for (const f of blocking) {
    L.push(`- \`${cell(f.file)}:${Number(f.line) || 0}\` **${cell(f.title)}**: ${clean(f.detail)}`);
    if (f.suggestion) L.push(`  - Suggested: ${clean(f.suggestion)}`);
  }
  L.push('', `### Content-safety screening: ${cell(scr.result || 'not reported')}`);
  const items = list(scr.items);
  if (items.length > 0) {
    L.push('| Section | Result | Note |', '| --- | --- | --- |');
    for (const i of items) L.push(`| ${cell(i.section)} | ${cell(i.result)} | ${cell(i.note)} |`);
  }
  L.push('', `### Tests to add (${tests.length})`);
  if (tests.length === 0) L.push('None.');
  for (const t of tests) L.push(`- \`${cell(t.file)}\`: ${clean(t.what)}`);
  if (other.length > 0) {
    L.push('', '### Not blocking');
    for (const f of other) L.push(`- \`${cell(f.file)}:${Number(f.line) || 0}\` ${cell(f.title)}: ${clean(f.detail)}`);
  }
  if (unv.length > 0) {
    L.push('', '### Not verified by this review');
    for (const u of unv) L.push(`- ${clean(u)}`);
  }
  L.push('', 'Tests and the build were not run by this review; the `verify` check covers them.');
  L.push('', '<details><summary>verdict.json</summary>', '', '```json',
    clean(JSON.stringify({ ...v, verdict }, null, 2)), '```', '', '</details>');
  return { verdict, blocking: blocking.length, comment: `${L.join('\n').slice(0, 60000)}\n` };
}

/** Remaining fractions from `agy usage --json`, or null when the shape is not recognised. */
export function quota(usageText) {
  let u;
  try { u = JSON.parse(usageText.replace(/^\uFEFF/, '')); } catch { return null; }
  const out = {};
  const groups = (u && u.command && u.command.data && u.command.data.groups) || [];
  for (const g of groups) for (const b of g.buckets || []) {
    if (b.id === 'gemini-5h' || b.id === 'gemini-weekly') out[b.id] = Number(b.remaining_fraction);
  }
  return Object.keys(out).length ? out : null;
}

function main(argv) {
  const [cmd, ...a] = argv;
  if (cmd === 'match') {
    const hit = matchPaths(lines(a[0]), read(a[1]).split('\n').map((s) => s.trim()).filter(Boolean));
    if (hit.length) process.stdout.write(`${hit.join('\n')}\n`);
    return hit.length ? 0 : 1;
  }
  if (cmd === 'render') {
    const r = render(read(a[0]), a[2], a[3], a[4], a[5] || '');
    if (r.attempt) { console.log(`attempt:${r.attempt}`); return 0; }
    fs.writeFileSync(a[1], r.comment);
    console.log(`done:${r.verdict}:${r.blocking}`);
    return 0;
  }
  if (cmd === 'screen') {
    const r = screen(read(a[0]), lines(a[1]), lines(a[2]));
    fs.writeFileSync(a[3], r.posted);
    console.log(r.hits.length ? `screened:${r.hits.length}` : 'clear');
    return 0;
  }
  if (cmd === 'quota') {
    const q = quota(read(a[0]));
    if (!q) { console.log('unreadable'); return 2; }
    const low = (q['gemini-5h'] ?? 1) < Number(a[1]) || (q['gemini-weekly'] ?? 1) < Number(a[2]);
    console.log(`five-hour=${q['gemini-5h'] ?? '?'} week=${q['gemini-weekly'] ?? '?'}`);
    return low ? 1 : 0;
  }
  console.error('usage: node review-lib.mjs match|render|screen|quota ...');
  return 2;
}

// Only when this file is the script being run: claude-ready.mjs imports the helpers above.
// Compared by real path, so a reviewer home reached through a junction still works.
const isMain = () => {
  try {
    const a = fs.realpathSync.native(process.argv[1]); const b = fs.realpathSync.native(fileURLToPath(import.meta.url));
    return process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
  } catch { return false; }
};
if (isMain() && process.argv.length > 2) {
  try { process.exitCode = main(process.argv.slice(2)); } catch (e) { console.error(String(e && e.message)); process.exitCode = 2; }
}
