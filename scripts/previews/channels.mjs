// channels.mjs: which Hosting preview channels are still needed. The site holds at most 50, and
// pr.yml opens one per pull request, so .github/workflows/preview-cleanup.yml runs this when a
// pull request closes and once a day.
//
//   node scripts/previews/channels.mjs                 list every channel and what would happen
//   node scripts/previews/channels.mjs --pr 12         the same, for one pull request's channels
//   node scripts/previews/channels.mjs --delete        remove the ones no longer needed
//
// A preview stays while its pull request is open or could not be read, for two days after closing
// when labelled gate-ready (a review page may still link to it), and through the day named by a
// comment on issue 55 that starts with "KEEP-PREVIEW pr=<number> until=<YYYY-MM-DD>", one such line
// for each preview.
// Needs gh and firebase-tools signed in. Exit 0 when all went well, 1 when a removal did not
// succeed, 2 when the facts could not be gathered (nothing is removed then).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const PROJECT = 'ninchendogs';
const SITE = 'ninchendogs';
const KEEP_ISSUE = 55;
const GATE_READY_MS = 2 * 24 * 60 * 60 * 1000;
const TRUSTED = new Set(['OWNER', 'MEMBER', 'COLLABORATOR']);

const channelId = (channel) => String(channel.name).split('/').pop();

/** The pull request a channel id belongs to, or null for live and every other channel. */
export const prOfChannel = (id) => {
  const m = /^pr(\d+)-/.exec(id);
  return m ? Number(m[1]) : null;
};

/** The calendar day in New York, as YYYY-MM-DD. */
export function easternDate(now) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(now));
  const get = (type) => parts.find((p) => p.type === type).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

const isDay = (text) => {
  const at = Date.parse(`${text}T00:00:00Z`);
  return !Number.isNaN(at) && new Date(at).toISOString().startsWith(text);
};

/**
 * The keep lines by trusted authors, from the top of each comment to its first other line: the repository is public, so anyone can comment. GitHub
 * shows a member whose membership is private as CONTRIBUTOR to the workflow's own token, so
 * `mayWrite` is asked about the author of a keep line the association alone does not settle.
 */
export function parseKeepLines(comments, mayWrite = () => false) {
  const lines = [];
  for (const c of comments) {
    const kept = [];
    for (const line of String(c.body || '').split(/\r?\n/)) {
      const m = /^KEEP-PREVIEW pr=(\d+) until=(\d{4}-\d{2}-\d{2})$/.exec(line);
      if (!m) break;
      if (isDay(m[2])) kept.push({ pr: Number(m[1]), until: m[2] });
    }
    if (kept.length && (TRUSTED.has(c.author_association) || mayWrite(c.user?.login))) lines.push(...kept);
  }
  return lines;
}

/**
 * Remove or keep, with a short reason, for each channel. `pulls` maps a pull request number to
 * its facts from the GitHub API; one that could not be read is simply absent. Whatever is
 * unclear is kept: every channel also expires by itself.
 */
export function chooseChannels({ channels, pulls, keepLines, now }) {
  const today = easternDate(now);
  return channels.map((channel) => {
    const id = channelId(channel);
    const pr = prOfChannel(id);
    const keep = (reason) => ({ id, action: 'keep', reason });
    if (pr === null) return keep('not a pull request preview');
    const pull = pulls.get(pr);
    if (pull?.state === 'open') return keep('its pull request is open');
    if (pull?.state !== 'closed' || !Array.isArray(pull.labels)) return keep('its pull request could not be read');
    const until = keepLines.filter((l) => l.pr === pr).map((l) => l.until).sort().pop();
    if (until && today <= until) return keep(`a keep line through ${until}`);
    // Written so that a closing time that cannot be read keeps the preview too.
    const twoDaysOn = now - Date.parse(pull.closed_at) >= GATE_READY_MS;
    if (pull.labels.some((l) => l.name === 'gate-ready') && !twoDaysOn) return keep('gate-ready, closed less than two days ago');
    return { id, action: 'remove', reason: pull.merged_at ? 'its pull request is merged' : 'its pull request is closed without merging' };
  });
}

// --- Reading GitHub and Hosting -----------------------------------------------------------------

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
// The installed copy, run by this same Node: the version pinned in package-lock.json.
const FIREBASE = fileURLToPath(new URL('../../node_modules/firebase-tools/lib/bin/firebase.js', import.meta.url));
const EXEC = { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 120000, stdio: ['ignore', 'pipe', 'pipe'] };

const gh = (args) => JSON.parse(execFileSync('gh', args, EXEC));

function firebase(args) {
  try {
    return JSON.parse(execFileSync(process.execPath, [FIREBASE, ...args, '--project', PROJECT, '--json', '--non-interactive'], EXEC)).result;
  } catch (e) {
    // With --json the reason is on stdout. Only that one line is passed on.
    let reason = null;
    try { reason = JSON.parse(e.stdout).error; } catch { /* no JSON answer */ }
    throw new Error(String(reason || 'firebase-tools gave no readable answer').split('\n')[0], { cause: e });
  }
}

/** The command: gathers the facts, prints the list and, with --delete, removes. Returns the exit code. */
export function run(argv, tools = {}) {
  const t = { gh, firebase, log: console.log, now: Date.now(), ...tools };
  // Strict: an option that is not known, or an empty number, stops here instead of widening the sweep.
  const { values } = parseArgs({ args: argv, options: { delete: { type: 'boolean' }, pr: { type: 'string' }, repo: { type: 'string' } } });
  if (values.pr !== undefined && !/^[1-9]\d*$/.test(values.pr)) throw new Error('--pr needs a pull request number');
  const repo = values.repo || process.env.GITHUB_REPOSITORY || 'eatduckart/ninchendogs';

  const listed = t.firebase(['hosting:channel:list', '--site', SITE]).channels;
  const channels = values.pr ? listed.filter((c) => prOfChannel(channelId(c)) === Number(values.pr)) : listed;
  const pages = t.gh(['api', `repos/${repo}/issues/${KEEP_ISSUE}/comments?per_page=100`, '--paginate', '--slurp']);
  if (!Array.isArray(pages) || !pages.every(Array.isArray)) throw new Error('the keep lines could not be read');
  const answers = new Map();
  // An answer that cannot be read counts as yes: keeping a preview a little longer is harmless.
  const mayWrite = (login) => {
    if (!login) return true;
    if (!answers.has(login)) {
      let yes = true;
      try { yes = ['admin', 'maintain', 'write'].includes(t.gh(['api', `repos/${repo}/collaborators/${encodeURIComponent(login)}/permission`]).permission); } catch { /* unread */ }
      answers.set(login, yes);
    }
    return answers.get(login);
  };
  const keepLines = parseKeepLines(pages.flat(), mayWrite);
  const pulls = new Map();
  for (const pr of new Set(channels.map((c) => prOfChannel(channelId(c))))) {
    if (pr === null) continue;
    try { pulls.set(pr, t.gh(['api', `repos/${repo}/pulls/${pr}`])); } catch { /* absent: its channels stay */ }
  }

  const rows = chooseChannels({ channels, pulls, keepLines, now: t.now });
  for (const r of rows) t.log(`${r.action.padEnd(6)}  ${r.id}  (${r.reason})`);
  const chosen = rows.filter((r) => r.action === 'remove');
  t.log(`${rows.length} channels looked at, ${chosen.length} no longer needed.`);
  if (!values.delete) {
    if (chosen.length) t.log('Listing only. Add --delete to remove them.');
    return 0;
  }

  let stayed = 0;
  for (const { id } of chosen) {
    try {
      t.firebase(['hosting:channel:delete', id, '--site', SITE, '--force']);
      t.log(`removed ${id}`);
    } catch (e) {
      stayed += 1;
      t.log(`could not remove ${id}: ${e.message}`);
    }
  }
  return stayed ? 1 : 0;
}

// Only when this file is the script being run (both sides by real path).
const isMain = () => {
  try { return fs.realpathSync.native(process.argv[1]) === fs.realpathSync.native(fileURLToPath(import.meta.url)); } catch { return false; }
};
if (isMain()) {
  try { process.exitCode = run(process.argv.slice(2)); } catch (e) { console.error(String((e && e.message) || e).split('\n')[0]); process.exitCode = 2; }
}
