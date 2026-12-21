// claude-ready.mjs: the no-model readiness check for Claude's scheduled review tasks.
// It asks GitHub what is waiting and prints one JSON object, so a run with nothing to do ends
// after one command, and path matching, the merge audit and the inbox state come out the same
// every time. It only reads: nothing is posted, set or changed.
//
//   node claude-ready.mjs routine   heads for the routine review, the merge audit, the deploy run
//   node claude-ready.mjs risky     heads for the higher-effort review, the second-opinion watch
//   node claude-ready.mjs inbox     open builder questions, owner notes to send, pages awaiting answers
//
// Options: --repo <owner/name> (default eatduckart/ninchendogs), --issue <n> (default 55),
// --audit-minutes <n> (default 180), --base <ref> (default origin/main), --now <ISO time>.
// Run it from a clone that has just fetched: the lists are read from <base>, never from the
// working tree. Exit 0 with JSON on stdout, or 2 with a message on stderr.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { matchPaths } from './review-lib.mjs';

export const LIMITS = {
  lines: 400, // added plus removed lines above which a head takes the higher-effort review
  files: 12, // changed files above which it does
  takeoverMin: 120, // a review/primary left pending this long is taken over
  secondPendingMin: 90, // review/second pending this long goes to the owner
  secondAbsentMin: 60, // a claude/ head with no review/second this long after verify does too
  heartbeatMin: 50, // the loop writes its heartbeat around each model turn; 50 is its own stale bound
  pageHours: 72, // a review page older than this is left to the twice-daily batch
};
const PREFIXES = ['codex/', 'claude/'];
const TRUSTED = new Set(['OWNER', 'MEMBER', 'COLLABORATOR']);

/** A list file's entries: # starts a comment, blank lines are skipped. */
export const parseList = (text) =>
  String(text).replace(/\r/g, '').split('\n').map((l) => l.replace(/#.*$/, '').trim()).filter(Boolean);

const minutesBetween = (from, to) => Math.round((to - Date.parse(from)) / 60000);

/**
 * Which review a head takes. `lists.risky` is null when the list could not be read: every
 * head then counts as risky, as in the second-opinion loop (lean towards the deeper review).
 */
export function classify(pr, lists, limits = LIMITS) {
  const paths = (pr.files || []).map((f) => f.path);
  const lines = (pr.additions || 0) + (pr.deletions || 0);
  const risky = lists.risky === null ? paths : matchPaths(lists.risky, paths);
  const look = matchPaths(lists.high || [], paths);
  const why = [];
  if (lists.risky === null) why.push('the risky-path list could not be read');
  else if (risky.length) why.push(`risky path: ${risky[0]}`);
  if (look.length) why.push(`look or binding path: ${look[0]}`);
  if (lines > limits.lines) why.push(`${lines} changed lines`);
  if ((pr.changedFiles || paths.length) > limits.files) why.push(`${pr.changedFiles || paths.length} changed files`);
  if (paths.length < (pr.changedFiles || 0)) why.push('the file list is incomplete');
  if ((pr.labels || []).some((l) => l.name === 'gate-ready')) why.push('gate-ready label');
  return {
    risky: risky.length > 0 || lists.risky === null,
    xhigh: matchPaths(lists.xhigh || [], paths).length > 0,
    deep: why.length > 0,
    why,
    lines,
    files: pr.changedFiles || paths.length,
  };
}

/**
 * The newest of several entries for one check: the rollup keeps every run on a head, so a
 * re-run sits beside the earlier one. By start time; an equal or missing time goes to the
 * later entry.
 */
const newest = (entries) => {
  const time = (c) => Date.parse(c.startedAt || '') || 0;
  return entries.reduce((best, c) => (best === null || time(c) >= time(best) ? c : best), null);
};

/** The verify check and the two review statuses on a pull request's head. */
export function headState(pr) {
  const roll = pr.statusCheckRollup || [];
  const v = newest(roll.filter((c) => c.__typename === 'CheckRun' && c.name === 'verify'));
  let verify = 'absent';
  if (v) verify = v.status === 'COMPLETED' ? String(v.conclusion || '').toLowerCase() : 'running';
  const status = (context) => {
    const s = newest(roll.filter((c) => c.__typename === 'StatusContext' && c.context === context));
    return s ? { state: String(s.state || '').toLowerCase(), at: s.startedAt || null } : null;
  };
  return {
    verify,
    verifyAt: v && v.completedAt && !v.completedAt.startsWith('0001') ? v.completedAt : null,
    primary: status('review/primary'),
    second: status('review/second'),
  };
}

// A branch in this repository only: a fork's pull request is never ours, whatever its name.
const ours = (pr) => !pr.isCrossRepository && PREFIXES.some((p) => String(pr.headRefName).startsWith(p));

/** The heads one review task takes this run, oldest pull request first, and what waits. */
export function reviewQueue(prs, lists, mode, now, limits = LIMITS) {
  const review = [];
  const waiting = [];
  for (const pr of [...prs].sort((a, b) => a.number - b.number)) {
    if (!ours(pr)) continue;
    if (pr.isDraft) { waiting.push({ pr: pr.number, why: 'draft' }); continue; }
    const s = headState(pr);
    if (s.verify !== 'success') { waiting.push({ pr: pr.number, why: `verify ${s.verify}` }); continue; }
    let takeover = false;
    if (s.primary) {
      const stale = s.primary.state === 'pending' && s.primary.at && minutesBetween(s.primary.at, now) > limits.takeoverMin;
      if (!stale) continue;
      takeover = true;
    }
    const c = classify(pr, lists, limits);
    if ((mode === 'risky') !== c.deep) continue;
    review.push({
      pr: pr.number, sha: pr.headRefOid, branch: pr.headRefName, files: c.files, lines: c.lines,
      risky: c.risky, xhigh: c.xhigh, why: c.why, takeover,
    });
  }
  return { review, waiting };
}

/** Ready heads whose second opinion looks paused. `loop` is the local loop's state, if known. */
export function secondWatch(prs, lists, now, loop, limits = LIMITS) {
  const flags = [];
  for (const pr of prs) {
    if (!ours(pr) || pr.isDraft) continue;
    const s = headState(pr);
    if (s.verify !== 'success') continue;
    const claudePr = String(pr.headRefName).startsWith('claude/');
    if (!claudePr && !classify(pr, lists, limits).risky) continue;
    const base = { pr: pr.number, sha: pr.headRefOid };
    if (s.second && s.second.state === 'pending' && s.second.at) {
      const m = minutesBetween(s.second.at, now);
      if (m > limits.secondPendingMin) flags.push({ ...base, note: `review/second pending for ${m} minutes` });
    } else if (!s.second && claudePr && s.verifyAt) {
      const m = minutesBetween(s.verifyAt, now);
      if (m > limits.secondAbsentMin) flags.push({ ...base, note: `no review/second ${m} minutes after verify` });
    }
  }
  const notes = [];
  if (loop) {
    if (loop.stop) notes.push('the STOP file is present');
    if (loop.installed && loop.heartbeatMin === null && !loop.stop) notes.push('no heartbeat file');
    else if (loop.heartbeatMin !== null && loop.heartbeatMin > limits.heartbeatMin) notes.push(`the heartbeat is ${loop.heartbeatMin} minutes old`);
  }
  return { flags, loop: loop || null, loopNotes: notes, paused: flags.length > 0 || notes.length > 0 };
}

/** Whether the second-opinion loop looks to be running on this PC right now. */
export const loopRunning = (loop, limits = LIMITS) =>
  Boolean(loop && loop.installed && !loop.stop && loop.heartbeatMin !== null && loop.heartbeatMin <= limits.heartbeatMin);

/**
 * Each recent merge against the merge rule. `departures` is empty when the rule held. A
 * claude/ head needs its second opinion only while the loop runs, so `loop` decides that one.
 */
export function auditMerges(merged, lists, now, minutes, loop = null, limits = LIMITS) {
  const out = [];
  for (const pr of merged) {
    if (!pr.mergedAt || minutesBetween(pr.mergedAt, now) > minutes) continue;
    const s = headState(pr);
    const c = classify(pr, lists, limits);
    const claudePr = String(pr.headRefName).startsWith('claude/');
    const departures = [];
    if (s.verify !== 'success') departures.push(`verify was ${s.verify} on the merged head`);
    if (!s.primary || s.primary.state !== 'success') departures.push(`review/primary was ${s.primary ? s.primary.state : 'absent'}`);
    if (s.second && s.second.state !== 'success') departures.push(`review/second was ${s.second.state}`);
    if (!s.second && claudePr && loopRunning(loop, limits)) departures.push('a claude/ head merged with no review/second while the loop runs');
    // Trusted authors only, as in the inbox: the repository is public.
    const bodies = (pr.comments || []).filter((x) => TRUSTED.has(x.authorAssociation)).map((x) => String(x.body || ''));
    const marker = bodies.findLast((b) => b.startsWith(`REVIEW primary head=${pr.headRefOid} verdict=pass`)) || null;
    if (!marker) departures.push('no passing primary verdict comment names the merged head');
    out.push({
      pr: pr.number, sha: pr.headRefOid, mergedAt: pr.mergedAt, risky: c.risky,
      second: s.second ? s.second.state : 'absent',
      evidence: Boolean(marker && (/ carried=/.test(marker.split('\n')[0]) || /^Reviewed with /m.test(marker))),
      departures,
      noted: bodies.some((b) => b.startsWith('Merge audit:')),
    });
  }
  return out;
}

/** The deploy runs on main, newest first. A run still queued or under way counts as fine. */
export function deployState(runs, mainSha) {
  const newest = runs[0] || null;
  const live = runs.find((r) => r.conclusion === 'success') || null;
  const ok = !newest || newest.status !== 'completed' || newest.conclusion === 'success';
  return {
    ok,
    newest: newest ? { sha7: String(newest.headSha).slice(0, 7), status: newest.status, conclusion: newest.conclusion || null, id: newest.databaseId } : null,
    liveSha7: live ? String(live.headSha).slice(0, 7) : null,
    mainSha7: mainSha ? mainSha.slice(0, 7) : null,
    mainIsLive: Boolean(live && mainSha && live.headSha === mainSha),
  };
}

const field = (line, name) => {
  const m = new RegExp(`(?:^|\\s)${name}=(\\S+)`).exec(line);
  return m ? m[1] : null;
};

/**
 * The inbox issue's open work, from the first line of each comment by a trusted author:
 * builder questions with no answer, owner notes not yet sent to the phone, and review pages
 * with a gate the owner has not answered in the inbox.
 */
export function inboxState(comments, now = Date.now(), limits = LIMITS) {
  const rows = comments
    .filter((c) => TRUSTED.has(c.authorAssociation))
    .map((c) => {
      const body = String(c.body || '').replace(/\r/g, '');
      return { at: c.createdAt, first: body.split('\n')[0].trim(), body };
    });
  const questions = [];
  const notes = [];
  const pages = [];
  rows.forEach((r, i) => {
    const later = rows.slice(i + 1).map((x) => x.first);
    if (r.first.startsWith('QUESTION lane=')) {
      const lane = field(r.first, 'lane'); const id = field(r.first, 'id');
      if (!lane || !id) return;
      const answered = later.some((l) => l.startsWith('ANSWER') && field(l, 'lane') === lane && field(l, 'id') === id);
      if (!answered) questions.push({ lane, id, at: r.at });
    } else if (r.first.startsWith('OWNER id=')) {
      const id = field(r.first, 'id');
      if (!id) return;
      const sent = later.some((l) => l.startsWith('NOTIFIED id=') && field(l, 'id') === id);
      const repeat = notes.some((n) => n.id === id) || rows.slice(0, i).some((x) => x.first.startsWith('OWNER id=') && field(x.first, 'id') === id);
      if (!sent && !repeat) {
        notes.push({ id, kind: field(r.first, 'kind'), due: field(r.first, 'due'), at: r.at, text: r.body.split('\n').slice(1, 4).join(' ').slice(0, 300) });
      }
    } else if (r.first.startsWith('Review page ')) {
      const meta = r.body.split('\n').map((l) => l.trim().replace(/^`+|`+$/g, '')).find((l) => l.startsWith('gates='));
      if (!meta || minutesBetween(r.at, now) > limits.pageHours * 60) return;
      const slug = field(meta, 'slug');
      const gates = String(field(meta, 'gates') || '').split(',').filter(Boolean);
      const laterPages = rows.slice(i + 1).filter((x) => x.first.startsWith('Review page ')).map((x) => x.body);
      const open = gates.filter((g) => {
        const id = g.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        if (later.some((l) => new RegExp(`^(Answer|Feedback) ${id}(\\s|[:.,]|$)`, 'i').test(l))) return false;
        return !laterPages.some((b) => new RegExp(`(^|\\n)\\s*\`*gates=(\\S*,)?${id}(,|\\s)`, 'i').test(b));
      });
      if (slug && open.length) pages.push({ page: r.first.slice('Review page '.length), slug, gates: open, at: r.at });
    }
  });
  return { questions, notes, pages };
}

/** The ids of every owner note already in the inbox, by a trusted author. */
export function ownerNoteIds(comments) {
  const ids = new Set();
  for (const c of comments) {
    if (!TRUSTED.has(c.authorAssociation)) continue;
    const first = String(c.body || '').split('\n')[0];
    const id = first.startsWith('OWNER id=') ? field(first, 'id') : null;
    if (id) ids.add(id);
  }
  return ids;
}

/** The Eastern date and half of the day, as owner-note keys use it: 2026-12-21-am. */
export function easternHalfDay(now) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(now));
  const get = (type) => parts.find((p) => p.type === type).value;
  return `${get('year')}-${get('month')}-${get('day')}-${Number(get('hour')) < 12 ? 'am' : 'pm'}`;
}

// --- Reading GitHub and the clone ---------------------------------------------------------------

const run = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
const gh = (args) => JSON.parse(run('gh', args));
const fromBase = (base, file) => { try { return run('git', ['show', `${base}:${file}`]); } catch { return null; } };

function readLists(base) {
  const cfg = 'scripts/review-loop/config';
  const risky = fromBase(base, `${cfg}/risky-paths.txt`);
  const high = fromBase(base, `${cfg}/primary-high-paths.txt`);
  const xhigh = fromBase(base, `${cfg}/xhigh-paths.txt`);
  return {
    risky: risky === null ? null : parseList(risky),
    high: high === null ? [] : parseList(high),
    xhigh: xhigh === null ? [] : parseList(xhigh),
  };
}

/** The name field of every pack on <base>, for the wording check. Printed, never posted. */
function rosterNames(base) {
  const names = [];
  let dirs;
  try { dirs = run('git', ['ls-tree', '-d', '--name-only', base, 'src/dogs/']).split('\n').filter(Boolean); } catch { return names; }
  for (const d of dirs) {
    const pack = fromBase(base, `${d}/pack.ts`);
    const m = pack && /^ {2}name: *['"]([^'"]+)['"]/m.exec(pack);
    if (m) names.push(m[1]);
  }
  return names;
}

function loopState(now) {
  const root = process.env.REVIEW_ROOT || path.join(os.homedir(), 'review-loop');
  if (!fs.existsSync(root)) return { installed: false, stop: false, heartbeatMin: null };
  let heartbeatMin = null;
  try { heartbeatMin = Math.round((now - fs.statSync(path.join(root, 'lock.d', 'heartbeat')).mtimeMs) / 60000); } catch { /* no heartbeat yet */ }
  return { installed: true, stop: fs.existsSync(path.join(root, 'STOP')), heartbeatMin };
}

const PR_FIELDS = 'number,headRefName,headRefOid,isDraft,isCrossRepository,labels,additions,deletions,changedFiles,files,statusCheckRollup';

function main(argv) {
  const mode = argv[0];
  if (!['routine', 'risky', 'inbox'].includes(mode)) {
    console.error('usage: node claude-ready.mjs routine|risky|inbox [--repo o/n] [--issue n] [--audit-minutes n] [--base ref] [--now iso]');
    return 2;
  }
  const opt = (name, fallback) => { const i = argv.indexOf(`--${name}`); return i > 0 && argv[i + 1] ? argv[i + 1] : fallback; };
  const repo = opt('repo', 'eatduckart/ninchendogs');
  const base = opt('base', 'origin/main');
  const now = opt('now', null) ? Date.parse(opt('now', null)) : Date.now();
  const out = { mode, at: new Date(now).toISOString() };

  const inboxComments = () => gh(['issue', 'view', opt('issue', '55'), '--repo', repo, '--json', 'comments']).comments || [];
  if (mode === 'inbox') {
    Object.assign(out, inboxState(inboxComments(), now));
    // Saved page answers are read by a model turn, so they are looked for twice an hour.
    out.pagesDue = new Date(now).getUTCMinutes() % 30 < 10;
    out.nothing = out.questions.length === 0 && out.notes.length === 0 && (out.pages.length === 0 || !out.pagesDue);
    console.log(JSON.stringify(out));
    return 0;
  }

  const lists = readLists(base);
  const open = gh(['pr', 'list', '--repo', repo, '--state', 'open', '--limit', '60', '--json', PR_FIELDS]);
  Object.assign(out, reviewQueue(open, lists, mode, now));
  if (lists.risky === null) out.listNote = 'the risky-path list could not be read from the base ref';
  if (out.review.length) out.names = rosterNames(base);
  let noted = new Set();
  try { noted = ownerNoteIds(inboxComments()); } catch { /* the notes are then treated as new */ }
  const loop = loopState(now);

  if (mode === 'routine') {
    const minutes = Number(opt('audit-minutes', '180'));
    // By merge time, not by creation: a long-lived pull request is audited when it merges.
    const since = new Date(now - minutes * 60000).toISOString().replace(/\.\d+Z$/, 'Z');
    const merged = gh(['pr', 'list', '--repo', repo, '--state', 'merged', '--search', `merged:>=${since}`, '--limit', '60', '--json', `${PR_FIELDS},mergedAt,comments`]);
    const audit = auditMerges(merged, lists, now, minutes, loop);
    out.audit = audit.filter((a) => a.departures.length > 0);
    out.audited = audit.length;
    const runs = gh(['run', 'list', '--repo', repo, '--workflow', 'deploy.yml', '--branch', 'main', '--limit', '6', '--json', 'databaseId,headSha,status,conclusion']);
    let mainSha = null;
    try { mainSha = run('git', ['rev-parse', base]).trim(); } catch { /* reported as null */ }
    out.deploy = deployState(runs, mainSha);
    out.deploy.noteId = out.deploy.newest ? `deploy-${out.deploy.newest.sha7}` : null;
    out.deploy.noted = noted.has(out.deploy.noteId);
    out.nothing = out.review.length === 0 && out.audit.every((a) => a.noted) && (out.deploy.ok || out.deploy.noted);
  } else {
    out.second = secondWatch(open, lists, now, loop);
    out.second.noteId = `second-${easternHalfDay(now)}`;
    out.second.noted = noted.has(out.second.noteId);
    out.nothing = out.review.length === 0 && (!out.second.paused || out.second.noted);
  }
  console.log(JSON.stringify(out));
  return 0;
}

// Only when this file is the script being run (both sides by real path, so a junction or a
// mapped drive still works).
const isMain = () => {
  try {
    const a = fs.realpathSync.native(process.argv[1]); const b = fs.realpathSync.native(fileURLToPath(import.meta.url));
    return process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
  } catch { return false; }
};
if (isMain()) {
  try { process.exitCode = main(process.argv.slice(2)); } catch (e) { console.error(String((e && e.message) || e).split('\n')[0]); process.exitCode = 2; }
}
