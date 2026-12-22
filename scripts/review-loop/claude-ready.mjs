// claude-ready.mjs: the no-model readiness check for Claude's scheduled review tasks.
// It asks GitHub what is waiting and prints one JSON object, so a run with nothing to do ends
// after one command, and path matching, the merge audit and the inbox state come out the same
// every time. It only reads: nothing is posted, set or changed.
//
//   node claude-ready.mjs routine   heads for the routine review, the merge audit, the deploy run
//   node claude-ready.mjs risky     heads for the higher-effort review, the second-opinion watch
//   node claude-ready.mjs second    heads that need a second opinion and have none yet
//   node claude-ready.mjs gates     packages to pre-screen, and whether a review page is due
//   node claude-ready.mjs inbox     open builder questions, owner notes to send, pages awaiting answers
//   node claude-ready.mjs prompts   each saved task prompt against the copy docs/REVIEW-LOOP.md prints
//   node claude-ready.mjs watch     waits, looking once a minute, until a task has work to do
//
// Options: --repo <owner/name> (default eatduckart/ninchendogs), --issue <n> (default 55),
// --audit-minutes <n> (default 180), --base <ref> (default origin/main), --now <ISO time>,
// --tasks-dir <folder> (default ~/.claude/scheduled-tasks). For watch: --for <minutes>
// (default 25, at most 175), --every <seconds> (default 60), --only <task> (the task that waits;
// default every task saved on this PC), --state <file> (its own small memory, the only file it
// writes; one for each waiting task). For inbox:
// --pages looks for saved page answers whatever the minute, and counts overdue as work.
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
  secondAbsentMin: 60, // a head that needs one and has none this long after verify does too
  pageHours: 72, // a review page older than this is left to the twice-daily batch
  packageDays: 5, // a merged package older than this is no longer offered for a pre-screen
  requestHours: 12, // a PAGE REQUEST line counts this long
  ownerWaitMin: 180, // an unanswered owner question is looked at again after this much daytime
  perRun: 3, // heads one review run takes
  retryMin: 30, // a waiting task is offered the same work again no sooner than this
  tries: 3, // and this many times a day; after that the first pass of each run has it
  waitMin: 175, // the longest a task may wait in one go
};
const PREFIXES = ['codex/', 'claude/'];
const TRUSTED = new Set(['OWNER', 'MEMBER', 'COLLABORATOR']);

/** A list file's entries: # starts a comment, blank lines are skipped. */
export const parseList = (text) =>
  String(text).replace(/\r/g, '').split('\n').map((l) => l.replace(/#.*$/, '').trim()).filter(Boolean);

const minutesBetween = (from, to) => Math.round((to - Date.parse(from)) / 60000);
const isTrusted = (c) => TRUSTED.has(c.authorAssociation);
const firstLine = (c) => String(c.body || '').replace(/\r/g, '').split('\n')[0].trim();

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
 * Whether a pull request merges only with a second opinion: any head on a risky path, and any
 * claude/ head beyond the shared logs. A list that was not read whole counts as needing one.
 */
export function needsSecond(pr, lists, limits = LIMITS) {
  if (classify(pr, lists, limits).risky) return true;
  const paths = (pr.files || []).map((f) => f.path);
  if (paths.length === 0 || paths.length < (pr.changedFiles || 0)) return true;
  if (!String(pr.headRefName).startsWith('claude/')) return false;
  return !lists.logs || matchPaths(lists.logs, paths).length < paths.length;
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

/**
 * Ready heads with no second opinion yet, oldest first. The first review's result is never
 * printed, so the second reader works without it. A head already sent back is left out: it is
 * about to change.
 */
export function secondQueue(prs, lists, now, limits = LIMITS) {
  const review = [];
  for (const pr of [...prs].sort((a, b) => a.number - b.number)) {
    if (!ours(pr) || pr.isDraft || !needsSecond(pr, lists, limits)) continue;
    const s = headState(pr);
    if (s.verify !== 'success') continue;
    if (s.primary && ['failure', 'error'].includes(s.primary.state)) continue;
    const takeover = Boolean(s.second && s.second.state === 'pending' && s.second.at && minutesBetween(s.second.at, now) > limits.takeoverMin);
    if (s.second && !takeover) continue;
    const c = classify(pr, lists, limits);
    review.push({ pr: pr.number, sha: pr.headRefOid, branch: pr.headRefName, files: c.files, lines: c.lines, xhigh: c.xhigh, takeover });
  }
  return review;
}

/**
 * Ready heads whose second opinion is late. A head with none is counted from the end of verify or
 * from when it left draft, whichever came later: `readyAt` gives that time for a pull request
 * number, or null when it was opened ready. While it cannot be read, the head is not called late.
 */
export function secondWatch(prs, lists, now, limits = LIMITS, readyAt = () => null) {
  const flags = [];
  for (const pr of prs) {
    if (!ours(pr) || pr.isDraft || !needsSecond(pr, lists, limits)) continue;
    const s = headState(pr);
    if (s.verify !== 'success' || (s.primary && ['failure', 'error'].includes(s.primary.state))) continue;
    const base = { pr: pr.number, sha: pr.headRefOid };
    if (s.second && s.second.state === 'pending' && s.second.at) {
      const m = minutesBetween(s.second.at, now);
      if (m > limits.secondPendingMin) flags.push({ ...base, note: `review/second pending for ${m} minutes` });
    } else if (!s.second && s.verifyAt) {
      const late = (at) => minutesBetween(at, now) > limits.secondAbsentMin;
      if (!late(s.verifyAt)) continue;
      let ready;
      try { ready = readyAt(pr.number); } catch { continue; }
      const from = ready && Date.parse(ready) > Date.parse(s.verifyAt) ? ready : s.verifyAt;
      if (late(from)) flags.push({ ...base, note: `no review/second ${minutesBetween(from, now)} minutes after ${from === ready ? 'it was marked ready' : 'verify'}` });
    }
  }
  return { flags, paused: flags.length > 0 };
}

/**
 * Each recent merge against the merge rule. `departures` is empty when the rule held. `listsAt`
 * gives the path lists in force when a pull request merged, or null when they cannot be read:
 * `today`, the lists of now, then judge it and the entry says so (`lists: 'today'`).
 */
export function auditMerges(merged, today, now, minutes, limits = LIMITS, listsAt = () => null) {
  const out = [];
  for (const pr of merged) {
    if (!pr.mergedAt || minutesBetween(pr.mergedAt, now) > minutes) continue;
    const then = listsAt(pr);
    const lists = then ?? today;
    const s = headState(pr);
    const c = classify(pr, lists, limits);
    const departures = [];
    if (s.verify !== 'success') departures.push(`verify was ${s.verify} on the merged head`);
    if (!s.primary || s.primary.state !== 'success') departures.push(`review/primary was ${s.primary ? s.primary.state : 'absent'}`);
    if (s.second && s.second.state !== 'success') departures.push(`review/second was ${s.second.state}`);
    if (!s.second && needsSecond(pr, lists, limits)) departures.push('merged without the second opinion this change needs');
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
      ...(then ? {} : { lists: 'today' }),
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
 * builder questions with no answer, owner notes not yet sent to the phone, review pages with a
 * gate the owner has not answered in the inbox, and owner questions that have waited through
 * three daytime hours (an ANSWER or WAITS line with the same lane and id settles one).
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
  const overdue = [];
  rows.forEach((r, i) => {
    const later = rows.slice(i + 1).map((x) => x.first);
    if (r.first.startsWith('QUESTION lane=')) {
      const lane = field(r.first, 'lane'); const id = field(r.first, 'id');
      if (!lane || !id) return;
      const answered = later.some((l) => l.startsWith('ANSWER') && field(l, 'lane') === lane && field(l, 'id') === id);
      if (!answered) questions.push({ lane, id, at: r.at });
    } else if (r.first.startsWith('ANSWER') && field(r.first, 'to') === 'owner') {
      const lane = field(r.first, 'lane'); const id = field(r.first, 'id');
      if (!lane || !id || minutesBetween(r.at, now) > limits.pageHours * 60) return;
      const word = new RegExp(`(^|[^\\w-])${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^\\w-]|$)`);
      // "item A1" and item=A1 name a queue item, never a question: the two numberings differ.
      const settled = rows.slice(i + 1).some((x) =>
        (/^(ANSWER|WAITS)\b/.test(x.first) && field(x.first, 'lane') === lane && field(x.first, 'id') === id)
        || (x.first.startsWith(`Answer lane=${lane} `) && /\((owner|no gate)\)/.test(x.first) && word.test(x.body.replace(/\bitem[= ]\S+/gi, ' '))));
      if (!settled && daytimeMinutes(Date.parse(r.at), now) >= limits.ownerWaitMin) overdue.push({ lane, id, at: r.at });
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
  return { questions, notes, pages, overdue };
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

/** The Eastern clock: date, hour and minute. */
export function eastern(now) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(now));
  const get = (type) => parts.find((p) => p.type === type).value;
  return { date: `${get('year')}-${get('month')}-${get('day')}`, hour: Number(get('hour')), minute: Number(get('minute')) };
}

/** The Eastern date and half of the day, as owner-note keys use it: 2026-12-21-am. */
export function easternHalfDay(now) {
  const e = eastern(now);
  return `${e.date}-${e.hour < 12 ? 'am' : 'pm'}`;
}

/** Minutes between two times that fall from 8 am to 11 pm Eastern, to the nearest five. */
export function daytimeMinutes(from, to) {
  let sum = 0;
  for (let t = from; t < to; t += 300000) { const { hour } = eastern(t); if (hour >= 8 && hour < 23) sum += 5; }
  return sum;
}

/**
 * Capture packages with no PRESCREEN line at their head, once verify and the first review have
 * passed (so a head about to change is not screened), and whether a review page is due: from
 * about 8:30 am and 5:30 pm Eastern until one is posted, or on a PAGE REQUEST line.
 */
export function gatesState(open, merged, comments, now, limits = LIMITS) {
  const rows = comments.filter(isTrusted).map((c) => ({ at: c.createdAt, first: firstLine(c) }));
  const screens = rows.filter((r) => r.first.startsWith('PRESCREEN pr='));
  const gate = (pr) => ours(pr) && (pr.labels || []).some((l) => l.name === 'gate-ready');
  const packages = [];
  const waiting = [];
  const screensOf = (pr) => screens.filter((r) => field(r.first, 'pr') === String(pr.number));
  const add = (pr, state) => {
    const mine = screensOf(pr);
    if (mine.some((r) => field(r.first, 'head') === pr.headRefOid)) return;
    const before = mine.at(-1);
    packages.push({ pr: pr.number, sha: pr.headRefOid, state, earlier: before ? { head: field(before.first, 'head'), result: field(before.first, 'result') } : null });
  };
  for (const pr of [...open].sort((a, b) => a.number - b.number)) {
    if (!gate(pr)) continue;
    const s = headState(pr);
    if (pr.isDraft) waiting.push({ pr: pr.number, why: 'draft' });
    else if (s.verify !== 'success' || !s.primary || s.primary.state !== 'success') waiting.push({ pr: pr.number, why: 'checks or first review' });
    else add(pr, 'open');
  }
  for (const pr of [...merged].sort((a, b) => a.number - b.number)) {
    if (!gate(pr) || !pr.mergedAt || minutesBetween(pr.mergedAt, now) > limits.packageDays * 1440) continue;
    // A package from before the PRESCREEN line existed has only this comment. With a line, the
    // line decides: one for an earlier head leaves the merged head still to screen.
    if (screensOf(pr).length === 0 && (pr.comments || []).some((c) => isTrusted(c) && firstLine(c).startsWith('Included in review page'))) continue;
    add(pr, 'merged');
  }
  const e = eastern(now);
  const at = e.hour * 60 + e.minute;
  const slot = at >= 510 && at < 720 ? 'am' : at >= 1050 && at < 1320 ? 'pm' : null;
  const posted = slot && rows.some((r) => r.first.startsWith(`Review page ${e.date} ${slot}`));
  const lastPage = rows.findLastIndex((r) => r.first.startsWith('Review page '));
  const asked = rows.findLast((r, i) => i > lastPage && r.first.startsWith('PAGE REQUEST') && minutesBetween(r.at, now) <= limits.requestHours * 60);
  return { packages, waiting, pageDue: Boolean(slot && !posted) || Boolean(asked), pageRequested: asked ? asked.at : null };
}

/** The prompts docs/REVIEW-LOOP.md prints: task id to text. */
export function printedPrompts(doc) {
  const out = {};
  const rx = /^Prompt for \*\*`([\w-]+)`\*\*[^\n]*\n(?:[^\n]+\n)*\n*```text\n([\s\S]*?)\n```/gm;
  for (const m of String(doc).replace(/\r/g, '').matchAll(rx)) out[m[1]] = m[2];
  return out;
}

/** A saved task file without its front matter. */
export const promptBody = (skill) => String(skill).replace(/\r/g, '').replace(/^---\n[\s\S]*?\n---\n/, '').trim();

/** Each printed prompt against its saved copy: same, different (with the first line) or absent. */
export function comparePrompts(printed, saved) {
  return Object.entries(printed).map(([task, text]) => {
    if (saved[task] == null) return { task, state: 'absent' };
    const a = text.trim().split('\n'); const b = promptBody(saved[task]).split('\n');
    const i = Array.from({ length: Math.max(a.length, b.length) }, (_, n) => n).find((n) => a[n] !== b[n]);
    return i === undefined ? { task, state: 'same' } : { task, state: 'different', line: i + 1 };
  });
}

/** What a look reads for each task, so a waiting task asks GitHub only for its own part. */
export const READS = {
  'review-routine': ['open', 'runs'],
  'review-risky': ['open'],
  'review-second': ['open'],
  'inbox-answers': ['comments'],
  'gate-batch': ['open', 'comments', 'merged'],
};

/**
 * The inbox for a task that waits: whole on the first look, then only what changed since.
 * `fetchSince(time)` gives the REST comments changed at or after a time, or all of them for null.
 * One removed meanwhile stays until the wait ends; each task's own first step reads afresh.
 */
export function inboxReader(fetchSince) {
  const rows = new Map();
  let newest = null;
  return () => {
    for (const c of fetchSince(newest)) {
      rows.set(c.id, { createdAt: c.created_at, body: c.body, authorAssociation: c.author_association });
      if (newest === null || c.updated_at > newest) newest = c.updated_at;
    }
    return [...rows.values()];
  };
}

/**
 * Which tasks have work, as { task, key, why }: one key per piece of work, so the same piece is
 * not offered twice. Parts of `seen` that were not read are left out. `seen.notes` gives the ids
 * of the owner notes already posted, and is asked only when a new one would be due.
 */
export function dueWork(seen, lists, now, limits = LIMITS, tasks = Object.keys(READS)) {
  const due = [];
  const add = (task, key, why) => { if (tasks.includes(task)) due.push({ task, key, why }); };
  const noted = (id) => (seen.notes ? seen.notes() : ownerNoteIds(seen.comments || [])).has(id);
  if (seen.open) {
    for (const r of reviewQueue(seen.open, lists, 'routine', now, limits).review) add('review-routine', `${r.pr}@${r.sha}`, `#${r.pr}`);
    for (const r of reviewQueue(seen.open, lists, 'risky', now, limits).review) add('review-risky', `${r.pr}@${r.sha}`, `#${r.pr}`);
    for (const r of secondQueue(seen.open, lists, now, limits)) add('review-second', `${r.pr}@${r.sha}`, `#${r.pr}`);
    const late = `second-${easternHalfDay(now)}`;
    if (tasks.includes('review-risky') && secondWatch(seen.open, lists, now, limits, seen.readyAt).paused && !noted(late)) add('review-risky', late, 'a late second opinion');
  }
  if (seen.runs) {
    const d = deployState(seen.runs, null);
    if (!d.ok && !noted(`deploy-${d.newest.sha7}`)) add('review-routine', `deploy-${d.newest.sha7}`, 'the newest deploy run stopped');
  }
  if (seen.comments) {
    const box = inboxState(seen.comments, now, limits);
    for (const q of box.questions) add('inbox-answers', `q-${q.lane}-${q.id}`, `question ${q.id}`);
    for (const n of box.notes) add('inbox-answers', `note-${n.id}`, `note ${n.id}`);
    for (const o of box.overdue) add('inbox-answers', `overdue-${o.lane}-${o.id}`, `owner question ${o.id} has waited`);
  }
  if (seen.comments && seen.open) {
    const g = gatesState(seen.open, seen.merged || [], seen.comments, now, limits);
    for (const p of g.packages) add('gate-batch', `${p.pr}@${p.sha}`, `package #${p.pr}`);
    if (g.pageRequested) add('gate-batch', `page-${g.pageRequested}`, 'a page was asked for');
  }
  return due;
}

const DAY = 86400000;
const plain = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});

/** What a waiting task remembers, from its file's parsed content: anything of another shape, or over a day old, is dropped. */
export function readMemory(value, now) {
  const fits = (x) => x && Number.isFinite(x.at) && Number.isFinite(x.tries) && now - x.at < DAY;
  return { keys: Object.fromEntries(Object.entries(plain(plain(value).keys)).filter(([, x]) => fits(x))) };
}

/**
 * The work to do now, by task, and the memory with each piece counted as offered. It counts from
 * the moment it is offered, so a run that stops part-way is not handed the same piece without end.
 */
export function pickWork(due, memory, now, limits = LIMITS) {
  const start = [];
  const offered = {};
  const keys = { ...readMemory(memory, now).keys };
  for (const { task, key, why } of due) {
    const k = `${task} ${key}`;
    const seen = keys[k];
    if (seen && (seen.tries >= limits.tries || now - seen.at < limits.retryMin * 60000)) continue;
    if (!offered[task]) { offered[task] = 0; start.push({ task, why: [] }); }
    if (task.startsWith('review-') && offered[task] >= limits.perRun) continue;
    offered[task] += 1;
    keys[k] = { at: now, tries: (seen ? seen.tries : 0) + 1 };
    start.find((s) => s.task === task).why.push(why);
  }
  return { start, memory: { keys } };
}

// --- Reading GitHub and the clone ---------------------------------------------------------------

const run = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 60000, stdio: ['ignore', 'pipe', 'pipe'] });
const gh = (args) => JSON.parse(run('gh', args));
const fromBase = (base, file) => { try { return run('git', ['show', `${base}:${file}`]); } catch { return null; } };

function readLists(base) {
  const cfg = 'scripts/review-loop/config';
  const risky = fromBase(base, `${cfg}/risky-paths.txt`);
  const high = fromBase(base, `${cfg}/primary-high-paths.txt`);
  const xhigh = fromBase(base, `${cfg}/xhigh-paths.txt`);
  const logs = fromBase(base, `${cfg}/log-paths.txt`);
  return {
    risky: risky === null ? null : parseList(risky),
    high: high === null ? [] : parseList(high),
    xhigh: xhigh === null ? [] : parseList(xhigh),
    logs: logs === null ? null : parseList(logs),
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

const PR_FIELDS = 'number,headRefName,headRefOid,isDraft,isCrossRepository,labels,additions,deletions,changedFiles,files,statusCheckRollup';

const DEPLOY_RUNS = (repo) => ['run', 'list', '--repo', repo, '--workflow', 'deploy.yml', '--branch', 'main', '--limit', '6', '--json', 'databaseId,headSha,status,conclusion'];
const MODES = ['routine', 'risky', 'second', 'gates', 'inbox', 'prompts', 'watch'];
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

function main(argv) {
  const mode = argv[0];
  if (!MODES.includes(mode)) {
    console.error(`usage: node claude-ready.mjs ${MODES.join('|')} [--repo o/n] [--issue n] [--audit-minutes n] [--base ref] [--now iso] [--tasks-dir folder] [--for minutes] [--every seconds] [--state file] [--only task] [--pages]`);
    return 2;
  }
  const opt = (name, fallback) => { const i = argv.indexOf(`--${name}`); return i > 0 && argv[i + 1] ? argv[i + 1] : fallback; };
  const repo = opt('repo', 'eatduckart/ninchendogs');
  const base = opt('base', 'origin/main');
  const now = opt('now', null) ? Date.parse(opt('now', null)) : Date.now();
  const tasksDir = opt('tasks-dir', path.join(os.homedir(), '.claude', 'scheduled-tasks'));
  const skill = (task) => { try { return fs.readFileSync(path.join(tasksDir, task, 'SKILL.md'), 'utf8'); } catch { return null; } };
  const out = { mode, at: new Date(now).toISOString() };

  const inboxComments = () => gh(['issue', 'view', opt('issue', '55'), '--repo', repo, '--json', 'comments']).comments || [];
  const openPrs = () => gh(['pr', 'list', '--repo', repo, '--state', 'open', '--limit', '60', '--json', PR_FIELDS]);
  // The newest time a pull request left draft; null when it never was one.
  const readyAt = (number) => {
    const [owner, name] = repo.split('/');
    const query = 'query($owner:String!,$name:String!,$number:Int!){repository(owner:$owner,name:$name){pullRequest(number:$number){timelineItems(last:1,itemTypes:READY_FOR_REVIEW_EVENT){nodes{...on ReadyForReviewEvent{createdAt}}}}}}';
    const node = gh(['api', 'graphql', '-f', `query=${query}`, '-f', `owner=${owner}`, '-f', `name=${name}`, '-F', `number=${number}`]).data.repository.pullRequest.timelineItems.nodes[0];
    return node ? node.createdAt : null;
  };
  const mergedPackages = () => gh(['pr', 'list', '--repo', repo, '--state', 'merged', '--label', 'gate-ready', '--limit', '30', '--json', 'number,headRefName,headRefOid,isCrossRepository,labels,mergedAt,comments']);
  if (mode === 'inbox') {
    Object.assign(out, inboxState(inboxComments(), now));
    // Saved page answers are read by a model turn, so they are looked for twice an hour, or when asked.
    const whole = argv.includes('--pages');
    out.pagesDue = whole || new Date(now).getUTCMinutes() % 30 < 10;
    out.nothing = out.questions.length === 0 && out.notes.length === 0 && (!whole || out.overdue.length === 0) && (out.pages.length === 0 || !out.pagesDue);
    console.log(JSON.stringify(out));
    return 0;
  }
  if (mode === 'prompts') {
    const printed = printedPrompts(fromBase(base, 'docs/REVIEW-LOOP.md') || '');
    out.prompts = comparePrompts(printed, Object.fromEntries(Object.keys(printed).map((t) => [t, skill(t)])));
    out.nothing = out.prompts.length > 0 && out.prompts.every((p) => p.state === 'same');
    console.log(JSON.stringify(out));
    return 0;
  }
  if (mode === 'gates') {
    Object.assign(out, gatesState(openPrs(), mergedPackages(), inboxComments(), now));
    out.nothing = out.packages.length === 0 && !out.pageDue;
    console.log(JSON.stringify(out));
    return 0;
  }

  const lists = readLists(base);
  if (mode === 'watch') {
    const only = opt('only', '').split(',').filter((name) => /^[a-z-]+$/.test(name));
    const file = opt('state', path.join(os.homedir(), `.ninchendogs-watch${only.map((name) => `-${name}`).join('')}.json`));
    const load = () => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return {}; /* a first run has no memory */ } };
    const save = (memory) => fs.writeFileSync(file, JSON.stringify(memory));
    const number = (name, fallback) => { const n = Number(opt(name, fallback)); return Number.isFinite(n) ? n : fallback; };
    const until = Date.now() + Math.min(LIMITS.waitMin, number('for', 25)) * 60000;
    const every = Math.max(30, number('every', 60)) * 1000;
    const tasks = (only.length ? only : Object.keys(READS)).filter((name) => READS[name] && skill(name) !== null);
    // A name that is no saved task would wait its whole time and see nothing.
    if (tasks.length === 0 || (argv.includes('--only') && only.length === 0)) throw new Error('watch: --only names no saved task');
    const reads = new Set(tasks.flatMap((name) => READS[name]));
    // The REST list: it can give only what changed, and it draws on another hourly budget than gh pr list.
    const inbox = inboxReader((since) => gh(['api', `repos/${repo}/issues/${opt('issue', '55')}/comments?per_page=100${since ? `&since=${since}` : ''}`, '--paginate', '--slurp']).flat());
    // While the notes cannot be read, a new one counts as already there, so ready heads still show.
    const seen = { readyAt, notes: () => { try { return ownerNoteIds(inbox()); } catch { return { has: () => true }; } } };
    let unread = 0;
    let why = '';
    for (let look = 0; ; look += 1) {
      try {
        if (reads.has('open')) seen.open = openPrs();
        if (reads.has('comments')) seen.comments = inbox();
        // The deploy run and the merged packages change slowly: every fifth look is enough.
        // They are read apart, so one that cannot be read does not hide the rest.
        if (look % 5 === 0) {
          if (reads.has('runs')) try { seen.runs = gh(DEPLOY_RUNS(repo)); } catch { /* read again on a later look */ }
          if (reads.has('merged')) try { seen.merged = mergedPackages(); } catch { /* read again on a later look */ }
        }
        const picked = pickWork(dueWork(seen, lists, Date.now(), LIMITS, tasks), load(), Date.now());
        unread = 0;
        if (picked.start.length) {
          save(picked.memory);
          console.log(JSON.stringify({ ...out, looks: look + 1, start: picked.start }));
          return 0;
        }
      } catch (e) {
        unread += 1;
        why = String((e && e.message) || e).split('\n')[0].slice(0, 200);
        if (unread >= 5) break;
      }
      if (Date.now() + every > until) break;
      sleep(every);
    }
    console.log(JSON.stringify({ ...out, start: [], ...(unread ? { unread: why } : {}) }));
    return 0;
  }

  const open = openPrs();
  if (lists.risky === null) out.listNote = 'the risky-path list could not be read from the base ref';
  if (mode === 'second') {
    out.review = secondQueue(open, lists, now);
    if (out.review.length) out.names = rosterNames(base);
    out.nothing = out.review.length === 0;
    console.log(JSON.stringify(out));
    return 0;
  }
  Object.assign(out, reviewQueue(open, lists, mode, now));
  if (out.review.length) out.names = rosterNames(base);
  let noted = new Set();
  try { noted = ownerNoteIds(inboxComments()); } catch { /* the notes are then treated as new */ }

  if (mode === 'routine') {
    const minutes = Number(opt('audit-minutes', '180'));
    // By merge time, not by creation: a long-lived pull request is audited when it merges.
    const since = new Date(now - minutes * 60000).toISOString().replace(/\.\d+Z$/, 'Z');
    const merged = gh(['pr', 'list', '--repo', repo, '--state', 'merged', '--search', `merged:>=${since}`, '--limit', '60', '--json', `${PR_FIELDS},mergedAt,mergeCommit,comments`]);
    // The lists as they stood on main just before each merge: its first parent.
    const listsAt = (pr) => {
      const then = pr.mergeCommit ? readLists(`${pr.mergeCommit.oid}^1`) : null;
      return then && then.risky !== null ? { ...then, logs: then.logs ?? lists.logs } : null;
    };
    const audit = auditMerges(merged, lists, now, minutes, LIMITS, listsAt);
    out.audit = audit.filter((a) => a.departures.length > 0);
    out.audited = audit.length;
    let mainSha = null;
    try { mainSha = run('git', ['rev-parse', base]).trim(); } catch { /* reported as null */ }
    out.deploy = deployState(gh(DEPLOY_RUNS(repo)), mainSha);
    out.deploy.noteId = out.deploy.newest ? `deploy-${out.deploy.newest.sha7}` : null;
    out.deploy.noted = noted.has(out.deploy.noteId);
    out.nothing = out.review.length === 0 && out.audit.every((a) => a.noted) && (out.deploy.ok || out.deploy.noted);
  } else {
    out.second = secondWatch(open, lists, now, LIMITS, readyAt);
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
