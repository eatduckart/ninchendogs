import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import {
  auditMerges, classify, comparePrompts, daytimeMinutes, deployState, dueWork, easternHalfDay, gatesState, headState, inboxReader, inboxState,
  needsSecond, ownerNoteIds, parseList, pickWork, printedPrompts, READS, readMemory, reviewQueue, secondQueue, secondWatch,
} from './claude-ready.mjs';

const NOW = Date.parse('2026-12-21T12:00:00Z');
const ago = (minutes) => new Date(NOW - minutes * 60000).toISOString();
const SHA = 'a'.repeat(40);

const lists = {
  risky: parseList('# risky\nsrc/sim/\nsrc/**/types.ts\nREVIEW.md\n'),
  high: parseList('src/engine/\nsrc/scenes/home/   # looks\ndocs/DESIGN.md\n'),
  xhigh: parseList('src/sim/\n'),
  logs: parseList('STATE.md\ndocs/DECISIONS.md\n'),
};

const check = (name, conclusion = 'SUCCESS', status = 'COMPLETED') =>
  ({ __typename: 'CheckRun', name, status, conclusion, completedAt: ago(30) });
const status = (context, state, minutes = 10) =>
  ({ __typename: 'StatusContext', context, state, startedAt: ago(minutes) });

const pr = (over = {}) => ({
  number: 10, headRefName: 'codex/topic', headRefOid: SHA, isDraft: false,
  additions: 40, deletions: 5, changedFiles: 2,
  files: [{ path: 'src/ui/Sheet.tsx' }, { path: 'src/ui/Sheet.test.tsx' }],
  statusCheckRollup: [check('verify')],
  ...over,
});

describe('classify', () => {
  it('keeps a small change outside every list on the routine review', () => {
    expect(classify(pr(), lists)).toMatchObject({ risky: false, deep: false, xhigh: false, why: [] });
  });
  it('sends a risky path to the higher-effort review and marks the xhigh subset', () => {
    const c = classify(pr({ files: [{ path: 'src/sim/world.ts' }] }), lists);
    expect(c).toMatchObject({ risky: true, deep: true, xhigh: true });
  });
  it('sends a look path to the higher-effort review without calling it risky', () => {
    const c = classify(pr({ files: [{ path: 'src/engine/eyelids.ts' }] }), lists);
    expect(c).toMatchObject({ risky: false, deep: true });
    expect(c.why[0]).toContain('src/engine/eyelids.ts');
  });
  it('sends a large change to the higher-effort review by lines or by files', () => {
    expect(classify(pr({ additions: 380, deletions: 30 }), lists).deep).toBe(true);
    expect(classify(pr({ changedFiles: 13 }), lists).deep).toBe(true);
    expect(classify(pr({ additions: 380, deletions: 20 }), lists).deep).toBe(false);
  });
  it('sends a head labelled gate-ready to the higher-effort review', () => {
    expect(classify(pr({ labels: [{ name: 'gate-ready' }] }), lists)).toMatchObject({ risky: false, deep: true });
    expect(classify(pr({ labels: [{ name: 'contract' }] }), lists).deep).toBe(false);
  });
  it('leans to the deeper review when the file list is incomplete or the risky list is unread', () => {
    expect(classify(pr({ changedFiles: 120, additions: 10, deletions: 0 }), lists).deep).toBe(true);
    expect(classify(pr(), { ...lists, risky: null })).toMatchObject({ risky: true, deep: true });
  });
});

describe('headState', () => {
  it('reads verify and both review statuses from one listing', () => {
    const s = headState(pr({ statusCheckRollup: [check('unit'), check('verify'), status('review/primary', 'SUCCESS'), status('review/second', 'PENDING')] }));
    expect(s.verify).toBe('success');
    expect(s.primary.state).toBe('success');
    expect(s.second.state).toBe('pending');
  });
  it('reports a verify check still under way, and an absent one', () => {
    expect(headState(pr({ statusCheckRollup: [check('verify', '', 'IN_PROGRESS')] })).verify).toBe('running');
    expect(headState(pr({ statusCheckRollup: [] })).verify).toBe('absent');
  });
  it('takes the newest run of a check when the head carries several', () => {
    const run = (conclusion, minutes, state = 'COMPLETED') => ({ ...check('verify', conclusion, state), startedAt: ago(minutes) });
    expect(headState(pr({ statusCheckRollup: [run('CANCELLED', 60), run('SUCCESS', 20)] })).verify).toBe('success');
    expect(headState(pr({ statusCheckRollup: [run('SUCCESS', 20), run('CANCELLED', 60)] })).verify).toBe('success');
    expect(headState(pr({ statusCheckRollup: [run('SUCCESS', 60), run('', 5, 'IN_PROGRESS')] })).verify).toBe('running');
    expect(headState(pr({ statusCheckRollup: [run('SUCCESS', 60), run('FAILURE', 5)] })).verify).toBe('failure');
    // With no start time to compare, the later entry in the listing is the newer one.
    expect(headState(pr({ statusCheckRollup: [check('verify', 'CANCELLED'), check('verify')] })).verify).toBe('success');
    const s = headState(pr({ statusCheckRollup: [check('verify'), status('review/primary', 'SUCCESS', 5), status('review/primary', 'PENDING', 50)] }));
    expect(s.primary.state).toBe('success');
  });
});

describe('reviewQueue', () => {
  const prs = [
    pr({ number: 3, isDraft: true }),
    pr({ number: 4, statusCheckRollup: [check('verify', '', 'IN_PROGRESS')] }),
    pr({ number: 5 }),
    pr({ number: 6, files: [{ path: 'src/scenes/home/camera.ts' }] }),
    pr({ number: 7, statusCheckRollup: [check('verify'), status('review/primary', 'SUCCESS')] }),
    pr({ number: 8, statusCheckRollup: [check('verify'), status('review/primary', 'PENDING', 30)] }),
    pr({ number: 9, statusCheckRollup: [check('verify'), status('review/primary', 'PENDING', 130)] }),
    pr({ number: 2, headRefName: 'someone/else' }),
  ];
  it('gives the routine task only small ready heads with no primary state', () => {
    const q = reviewQueue(prs, lists, 'routine', NOW);
    expect(q.review.map((r) => r.pr)).toEqual([5, 9]);
    expect(q.review[1].takeover).toBe(true);
    expect(q.waiting).toEqual([{ pr: 3, why: 'draft' }, { pr: 4, why: 'verify running' }]);
  });
  it('gives the higher-effort task the look, risky and large heads', () => {
    expect(reviewQueue(prs, lists, 'risky', NOW).review.map((r) => r.pr)).toEqual([6]);
  });
  it('gives every ready head to exactly one task', () => {
    const many = [pr({ number: 1 }), pr({ number: 2, additions: 900 }), pr({ number: 3, files: [{ path: 'src/ui/types.ts' }] })];
    const seen = [...reviewQueue(many, lists, 'routine', NOW).review, ...reviewQueue(many, lists, 'risky', NOW).review].map((r) => r.pr).sort();
    expect(seen).toEqual([1, 2, 3]);
  });
  it('leaves a pull request from a fork alone, whatever its branch is called', () => {
    const forks = [pr({ number: 1, isCrossRepository: true }), pr({ number: 2, headRefName: 'claude/log', isCrossRepository: true, additions: 900 })];
    expect(reviewQueue(forks, lists, 'routine', NOW)).toEqual({ review: [], waiting: [] });
    expect(reviewQueue(forks, lists, 'risky', NOW)).toEqual({ review: [], waiting: [] });
  });
});

describe('the second opinion', () => {
  const riskyFiles = [{ path: 'src/sim/world.ts' }];
  const logFiles = [{ path: 'STATE.md' }, { path: 'docs/DECISIONS.md' }];
  it('is needed on a risky path and on a claude/ head beyond the shared logs', () => {
    expect(needsSecond(pr(), lists)).toBe(false);
    expect(needsSecond(pr({ files: riskyFiles }), lists)).toBe(true);
    expect(needsSecond(pr({ headRefName: 'claude/topic' }), lists)).toBe(true);
    expect(needsSecond(pr({ headRefName: 'claude/log', files: logFiles }), lists)).toBe(false);
    expect(needsSecond(pr({ headRefName: 'claude/log', files: [...logFiles, { path: 'src/ui/Sheet.tsx' }] }), lists)).toBe(true);
  });
  it('is needed when a list or the file list could not be read whole', () => {
    expect(needsSecond(pr({ headRefName: 'claude/log', files: logFiles }), { ...lists, logs: null })).toBe(true);
    expect(needsSecond(pr({ headRefName: 'claude/log', files: logFiles, changedFiles: 9 }), lists)).toBe(true);
    expect(needsSecond(pr({ changedFiles: 140 }), lists)).toBe(true);
    expect(needsSecond(pr(), { ...lists, risky: null })).toBe(true);
  });
  it('queues ready heads that have none, takes over a stale one and leaves a head already sent back', () => {
    const roll = (...extra) => ({ files: riskyFiles, statusCheckRollup: [check('verify'), ...extra] });
    const q = secondQueue([
      pr({ number: 9, ...roll() }),
      pr({ number: 1, ...roll(status('review/second', 'PENDING', 20)) }),
      pr({ number: 2, ...roll(status('review/second', 'PENDING', 130)) }),
      pr({ number: 3, ...roll(status('review/second', 'SUCCESS')) }),
      pr({ number: 4, ...roll(status('review/primary', 'FAILURE')) }),
      pr({ number: 5, ...roll(status('review/primary', 'SUCCESS')) }),
      pr({ number: 6, ...roll(), isDraft: true }),
      pr({ number: 7, ...roll(), isCrossRepository: true }),
      pr({ number: 8 }),
    ], lists, NOW);
    expect(q.map((r) => r.pr)).toEqual([2, 5, 9]);
    expect(q[0].takeover).toBe(true);
    expect(JSON.stringify(q)).not.toContain('primary');
  });
  it('is late when pending past its limit, or absent an hour after verify', () => {
    const old = { ...check('verify'), completedAt: ago(70) };
    const w = secondWatch([
      pr({ number: 1, files: riskyFiles, statusCheckRollup: [check('verify'), status('review/second', 'PENDING', 95)] }),
      pr({ number: 2, files: riskyFiles, statusCheckRollup: [check('verify'), status('review/second', 'PENDING', 20)] }),
      pr({ number: 3, headRefName: 'claude/topic', statusCheckRollup: [old] }),
      pr({ number: 4, headRefName: 'claude/log', files: logFiles, statusCheckRollup: [old] }),
      pr({ number: 5, statusCheckRollup: [old] }),
      pr({ number: 6, files: riskyFiles, statusCheckRollup: [old, status('review/primary', 'FAILURE')] }),
    ], lists, NOW);
    expect(w.flags.map((x) => x.pr)).toEqual([1, 3]);
    expect(w.paused).toBe(true);
    expect(secondWatch([], lists, NOW).paused).toBe(false);
  });
  it('counts from when a head left draft, when that came after verify', () => {
    const long = pr({ files: riskyFiles, statusCheckRollup: [{ ...check('verify'), completedAt: ago(250) }] });
    const notes = (readyAt) => secondWatch([long], lists, NOW, undefined, readyAt).flags.map((x) => x.note);
    expect(notes(() => ago(5))).toEqual([]);
    expect(notes(() => ago(61))).toEqual(['no review/second 61 minutes after it was marked ready']);
    expect(notes(() => ago(300))).toEqual(['no review/second 250 minutes after verify']);
    expect(notes(() => null)).toEqual(['no review/second 250 minutes after verify']);
    expect(notes(() => { throw new Error('not reachable'); })).toEqual([]);
  });
  it('asks when a head left draft only for one that would be late', () => {
    const asked = [];
    secondWatch([pr({ files: riskyFiles })], lists, NOW, undefined, (n) => { asked.push(n); return null; });
    expect(asked).toEqual([]);
  });
});

describe('auditMerges', () => {
  const said = (body, authorAssociation = 'MEMBER') => ({ body, authorAssociation });
  const marker = { authorAssociation: 'MEMBER', body: `REVIEW primary head=${SHA} verdict=pass\nReviewed with /code-review medium by a model; diff read in full: 2 files, 45 lines.` };
  const merged = (over = {}) => pr({ mergedAt: ago(20), comments: [marker], statusCheckRollup: [check('verify'), status('review/primary', 'SUCCESS')], ...over });
  it('finds nothing to report when the merge rule held', () => {
    const [a] = auditMerges([merged()], lists, NOW, 180);
    expect(a.departures).toEqual([]);
    expect(a.evidence).toBe(true);
  });
  it('reports a merged head without a primary pass or without its verdict comment', () => {
    const [a] = auditMerges([merged({ comments: [], statusCheckRollup: [check('verify')] })], lists, NOW, 180);
    expect(a.departures).toHaveLength(2);
  });
  it('reports a change merged without the second opinion it needs, and one that asked for changes', () => {
    const missing = ['merged without the second opinion this change needs'];
    expect(auditMerges([merged({ headRefName: 'claude/topic' })], lists, NOW, 180)[0].departures).toEqual(missing);
    expect(auditMerges([merged({ files: [{ path: 'src/sim/world.ts' }] })], lists, NOW, 180)[0].departures).toEqual(missing);
    expect(auditMerges([merged({ headRefName: 'claude/log', files: [{ path: 'STATE.md' }], changedFiles: 1 })], lists, NOW, 180)[0].departures).toEqual([]);
    const withSecond = merged({ statusCheckRollup: [check('verify'), status('review/primary', 'SUCCESS'), status('review/second', 'FAILURE')] });
    expect(auditMerges([withSecond], lists, NOW, 180)[0].departures).toEqual(['review/second was failure']);
  });
  it('judges each merge by the lists in force when it merged', () => {
    const shell = { files: [{ path: 'src/shell/game.ts' }], changedFiles: 1 };
    const grown = { ...lists, risky: parseList('src/sim/\nsrc/shell/\n') };
    const listsAt = (pr) => ({ 1: lists, 2: grown })[pr.number] ?? null;
    const [before, after, unread] = auditMerges([merged({ number: 1, ...shell }), merged({ number: 2, ...shell }), merged({ number: 3, ...shell })], grown, NOW, 180, undefined, listsAt);
    expect(before).toMatchObject({ departures: [], risky: false });
    expect(before.lists).toBeUndefined();
    expect(after.departures).toEqual(['merged without the second opinion this change needs']);
    // Where they cannot be read, today's lists judge it, and the entry says so.
    expect(unread).toMatchObject({ departures: ['merged without the second opinion this change needs'], lists: 'today' });
  });
  it('looks only inside its window, remembers an audit note and accepts a carried verdict as evidence', () => {
    expect(auditMerges([merged({ mergedAt: ago(200) })], lists, NOW, 180)).toEqual([]);
    const carried = said(`REVIEW primary head=${SHA} verdict=pass carried=${'b'.repeat(40)}`);
    const [a] = auditMerges([merged({ comments: [carried, said('Merge audit: noted earlier')] })], lists, NOW, 180);
    expect(a).toMatchObject({ evidence: true, noted: true });
  });
  it('reads verdict and audit comments from trusted authors only', () => {
    const outside = [said(`REVIEW primary head=${SHA} verdict=pass`, 'NONE'), said('Merge audit: noted earlier', 'NONE')];
    const [a] = auditMerges([merged({ comments: outside })], lists, NOW, 180);
    expect(a.departures).toEqual(['no passing primary verdict comment names the merged head']);
    expect(a.noted).toBe(false);
  });
  it('asks for a passing verdict comment on the merged head, and takes the newest one', () => {
    const changes = said(`REVIEW primary head=${SHA} verdict=changes\nReviewed with /code-review high by a model; diff read in full: 2 files, 45 lines.`);
    expect(auditMerges([merged({ comments: [changes] })], lists, NOW, 180)[0].departures).toEqual(['no passing primary verdict comment names the merged head']);
    const [a] = auditMerges([merged({ comments: [changes, said(`REVIEW primary head=${SHA} verdict=pass`), marker] })], lists, NOW, 180);
    expect(a).toMatchObject({ departures: [], evidence: true });
  });
});

describe('deployState', () => {
  const runOf = (sha, status_, conclusion) => ({ databaseId: 1, headSha: sha, status: status_, conclusion });
  it('treats a queued or running newest run as fine and names the live build', () => {
    const d = deployState([runOf('c'.repeat(40), 'in_progress', ''), runOf(SHA, 'completed', 'success')], 'c'.repeat(40));
    expect(d).toMatchObject({ ok: true, liveSha7: 'aaaaaaa', mainIsLive: false });
  });
  it('says so when the newest run stopped short of live', () => {
    expect(deployState([runOf(SHA, 'completed', 'failure')], SHA).ok).toBe(false);
    expect(deployState([runOf(SHA, 'completed', 'cancelled')], SHA).ok).toBe(false);
    expect(deployState([runOf(SHA, 'completed', 'success')], SHA)).toMatchObject({ ok: true, mainIsLive: true });
  });
});

describe('inboxState', () => {
  const c = (body, minutes, authorAssociation = 'MEMBER') => ({ body, createdAt: ago(minutes), authorAssociation });
  it('keeps a question open until an answer carries the same lane and id', () => {
    const s = inboxState([
      c('QUESTION lane=A id=A1 item=A1\nwords', 50),
      c('QUESTION lane=B id=B1 item=B2\nwords', 40),
      c('ANSWER lane=A id=A1 by=claude\nwords', 30),
      c('QUESTION lane=C id=C9 item=C1', 20, 'NONE'),
    ]);
    expect(s.questions.map((q) => q.id)).toEqual(['B1']);
  });
  it('lists an owner note once, until it is marked as sent', () => {
    const open = inboxState([c('OWNER id=page-2026-12-21-am kind=page due=5pm\nA page is ready.\nDefault: switches stay as today.', 30), c('OWNER id=page-2026-12-21-am kind=page', 10)]);
    expect(open.notes).toHaveLength(1);
    expect(open.notes[0]).toMatchObject({ id: 'page-2026-12-21-am', kind: 'page', due: '5pm' });
    const sent = inboxState([c('OWNER id=floor-2026-12-22 kind=floor', 30), c('NOTIFIED id=floor-2026-12-22 push=sent', 20), c('OWNER id=floor-2026-12-22 kind=floor', 5)]);
    expect(sent.notes).toEqual([]);
  });
  it('keeps a review page open until each of its gates has an answer or feedback in the inbox', () => {
    const s = inboxState([
      c('Review page 2026-12-21 am\ngates=G21,G25 slug=1234-abcd\nhttps://example.invalid/page', 60),
      c('Answer G21 hud.controls=icons\nwords', 30),
      c('Review page 2026-12-20 pm\nno machine line', 300),
    ], NOW);
    expect(s.pages).toEqual([expect.objectContaining({ page: '2026-12-21 am', slug: '1234-abcd', gates: ['G25'] })]);
    const done = inboxState([c('Review page 2026-12-21 am\ngates=G21 slug=1234-abcd', 60), c('Feedback g21\nwords', 30)], NOW);
    expect(done.pages).toEqual([]);
  });
  it('reads an indented or quoted gates line, and an answer followed by punctuation', () => {
    const s = inboxState([c('Review page 2026-12-21 am\n   `gates=G21,G22 slug=1234-abcd`', 60), c('Answer G21: hud.controls=icons', 30)], NOW);
    expect(s.pages[0].gates).toEqual(['G22']);
  });
  it('leaves a gate to its newer page, and an aged page to the twice-daily batch', () => {
    const s = inboxState([
      c('Review page 2026-12-20 pm\ngates=G21,G25 slug=aaaa', 900),
      c('Review page 2026-12-21 am\ngates=G25 slug=bbbb', 60),
    ], NOW);
    expect(s.pages.map((p) => [p.slug, p.gates])).toEqual([['aaaa', ['G21']], ['bbbb', ['G25']]]);
    expect(inboxState([c('Review page 2026-12-17 am\ngates=G21 slug=aaaa', 73 * 60)], NOW).pages).toEqual([]);
  });
  it('offers an owner question again after three daytime hours, until it is settled', () => {
    const at = Date.parse('2026-12-21T20:00:00Z'); // 3 pm Eastern
    const row = (body, hoursBefore) => ({ body, createdAt: new Date(at - hoursBefore * 3600000).toISOString(), authorAssociation: 'MEMBER' });
    const asked = (id, h) => row(`ANSWER lane=A id=${id} by=claude to=owner\nwords`, h);
    const ids = (rows) => inboxState(rows, at).overdue.map((o) => o.id);
    expect(ids([asked('A1', 4), asked('A2', 2)])).toEqual(['A1']);
    expect(ids([asked('A1', 4), row('Answer lane=A id=A1 item=x (owner): yes', 1)])).toEqual([]);
    expect(ids([asked('A1', 4), row('Answer lane=A id=loop item=x (owner): rulings\nThese answer id=A15, A16.', 1)])).toEqual(['A1']);
    expect(ids([asked('A1', 4), row('Answer lane=A id=loop item=x (owner): rulings\nThese answer id=A15, A1.', 1)])).toEqual([]);
    expect(ids([asked('A1', 4), row('Answer lane=A id=A13 item=A1 (owner): hold A15\nThe next is item A1.', 1)])).toEqual(['A1']);
    expect(ids([asked('A1', 4), row('Answer lane=A id=A1 (no gate): yes', 1)])).toEqual([]);
    expect(ids([asked('A1', 4), row('WAITS lane=A id=A1 by=claude', 1)])).toEqual([]);
    expect(ids([asked('A1', 4), row('WAITS lane=B id=A1 by=claude', 1)])).toEqual(['A1']);
  });
  it('collects the ids of owner notes already posted, from trusted authors only', () => {
    const ids = ownerNoteIds([c('OWNER id=deploy-abc1234 kind=deploy', 9), c('OWNER id=second-2026-12-21-am kind=second', 8, 'NONE'), c('ANSWER lane=A id=A1', 7)]);
    expect([...ids]).toEqual(['deploy-abc1234']);
  });
  it('skips a marker line whose id or lane is empty', () => {
    const rows = [c('QUESTION lane= id=A1', 9), c('QUESTION lane=A id= item=A1', 8), c('OWNER id= kind=deploy', 7)];
    expect(inboxState(rows, NOW)).toEqual({ questions: [], notes: [], pages: [], overdue: [] });
    expect(ownerNoteIds(rows).size).toBe(0);
  });
});

describe('easternHalfDay', () => {
  it('names the Eastern date and half of the day', () => {
    expect(easternHalfDay(Date.parse('2026-12-21T12:00:00Z'))).toBe('2026-12-21-am');
    expect(easternHalfDay(Date.parse('2026-12-21T17:00:00Z'))).toBe('2026-12-21-pm');
    expect(easternHalfDay(Date.parse('2026-12-22T03:30:00Z'))).toBe('2026-12-21-pm');
  });
});

describe('daytimeMinutes', () => {
  it('counts only 8 am to 11 pm Eastern', () => {
    expect(daytimeMinutes(Date.parse('2026-12-21T17:00:00Z'), Date.parse('2026-12-21T20:00:00Z'))).toBe(180);
    // 10 pm to 9 am holds one hour of each day.
    expect(daytimeMinutes(Date.parse('2026-12-22T03:00:00Z'), Date.parse('2026-12-22T14:00:00Z'))).toBe(120);
  });
});

describe('gatesState', () => {
  const at = Date.parse('2026-12-21T16:00:00Z'); // 11 am Eastern
  const c = (body, minutes, authorAssociation = 'MEMBER') => ({ body, createdAt: new Date(at - minutes * 60000).toISOString(), authorAssociation });
  const passed = [check('verify'), status('review/primary', 'SUCCESS')];
  const pack = (over = {}) => pr({ labels: [{ name: 'gate-ready' }], statusCheckRollup: passed, ...over });
  it('offers a package once its checks and first review have passed and it has no line at its head', () => {
    const g = gatesState([
      pack({ number: 1 }), pack({ number: 2, statusCheckRollup: [check('verify')] }), pack({ number: 3, isDraft: true }),
      pack({ number: 4 }), pack({ number: 5 }), pr({ number: 6, statusCheckRollup: passed }),
    ], [], [
      c(`PRESCREEN pr=4 head=${SHA} result=held`, 30),
      c(`PRESCREEN pr=5 head=${'b'.repeat(40)} result=pass`, 30),
      c(`PRESCREEN pr=1 head=${SHA} result=pass`, 30, 'NONE'),
    ], at);
    expect(g.packages.map((p) => p.pr)).toEqual([1, 5]);
    expect(g.packages[1].earlier).toEqual({ head: 'b'.repeat(40), result: 'pass' });
    expect(g.waiting.map((w) => w.pr)).toEqual([2, 3]);
  });
  it('keeps offering a merged package for five days, unless a page already carried it', () => {
    const merged = (n, days, comments = []) => pack({ number: n, mergedAt: new Date(at - days * 86400000).toISOString(), comments });
    const g = gatesState([], [merged(1, 1), merged(2, 6), merged(3, 1, [c('Included in review page 2026-12-20 pm', 60)])], [], at);
    expect(g.packages.map((p) => [p.pr, p.state])).toEqual([[1, 'merged']]);
    const paged = [merged(3, 1, [c('Included in review page 2026-12-20 pm', 60)])];
    const later = gatesState([], paged, [c(`PRESCREEN pr=3 head=${'b'.repeat(40)} result=pass`, 70)], at);
    expect(later.packages).toEqual([{ pr: 3, sha: SHA, state: 'merged', earlier: { head: 'b'.repeat(40), result: 'pass' } }]);
    expect(gatesState([], paged, [c(`PRESCREEN pr=3 head=${SHA} result=pass`, 70)], at).packages).toEqual([]);
  });
  it('says a page is due in its half day until one is posted, or on request', () => {
    const due = (iso, rows = []) => gatesState([], [], rows, Date.parse(iso)).pageDue;
    expect(due('2026-12-21T13:30:00Z')).toBe(true); // 8:30 am
    expect(due('2026-12-21T13:29:00Z')).toBe(false);
    expect(due('2026-12-21T22:29:00Z')).toBe(false);
    expect(due('2026-12-21T22:30:00Z')).toBe(true); // 5:30 pm
    expect(due('2026-12-21T12:30:00Z')).toBe(false); // 7:30 am
    expect(due('2026-12-21T19:00:00Z')).toBe(false); // 2 pm
    expect(due('2026-12-21T16:00:00Z', [c('Review page 2026-12-21 am', 60)])).toBe(false);
    expect(due('2026-12-21T16:00:00Z', [c('Review page 2026-12-21 am', 60), c('PAGE REQUEST', 5)])).toBe(true);
    expect(due('2026-12-21T16:00:00Z', [c('PAGE REQUEST', 65), c('Review page 2026-12-21 am', 60)])).toBe(false);
  });
});

describe('the saved prompts', () => {
  const doc = 'Prompt for **`one`** (a model), as saved:\n\n```text\nfirst\nsecond\n```\n\nPrompt for **`two`** (a model),\non two lines:\n\n```text\nonly\n```\n';
  it('reads each printed prompt and names the first line that differs', () => {
    const printed = printedPrompts(doc);
    expect(printed).toEqual({ one: 'first\nsecond', two: 'only' });
    const skill = (body) => `---\nname: x\ndescription: y\n---\n\n${body}\n`;
    expect(comparePrompts(printed, { one: skill('first\nsecond').replaceAll('\n', '\r\n'), two: skill('other') }))
      .toEqual([{ task: 'one', state: 'same' }, { task: 'two', state: 'different', line: 1 }]);
    expect(comparePrompts(printed, {})[0]).toEqual({ task: 'one', state: 'absent' });
  });
  it('finds the prompts this repository prints', () => {
    const real = printedPrompts(fs.readFileSync(new URL('../../docs/REVIEW-LOOP.md', import.meta.url), 'utf8'));
    expect(Object.keys(real)).toEqual(expect.arrayContaining(['review-routine', 'review-risky', 'gate-batch', 'inbox-answers']));
  });
});

describe('waiting for work', () => {
  const c = (body, minutes) => ({ body, createdAt: ago(minutes), authorAssociation: 'MEMBER' });
  it('names each task with work, one key per piece', () => {
    const due = dueWork({
      open: [pr({ number: 1 }), pr({ number: 2, files: [{ path: 'src/sim/world.ts' }] })],
      comments: [c('QUESTION lane=A id=A1 item=x', 5), c('OWNER id=n1 kind=page due=none', 5)],
    }, lists, NOW);
    expect(due.map((d) => [d.task, d.key])).toEqual([
      ['review-routine', `1@${SHA}`], ['review-risky', `2@${SHA}`], ['review-second', `2@${SHA}`],
      ['inbox-answers', 'q-A-A1'], ['inbox-answers', 'note-n1'],
    ]);
    expect(dueWork({ open: [], comments: [] }, lists, NOW)).toEqual([]);
  });
  it('reads for each task only its own part, and the inbox for no reviewer', () => {
    expect(Object.keys(READS).filter((task) => READS[task].includes('comments'))).toEqual(['inbox-answers', 'gate-batch']);
    const risky = pr({ files: [{ path: 'src/sim/world.ts' }] });
    let asked = 0;
    const notes = () => { asked += 1; return new Set(); };
    expect(dueWork({ open: [risky], notes }, lists, NOW, undefined, ['review-second']).map((d) => d.task)).toEqual(['review-second']);
    expect(dueWork({ open: [pr()], notes }, lists, NOW, undefined, ['review-routine']).map((d) => d.task)).toEqual(['review-routine']);
    expect(asked).toBe(0);
    // Only when a note would be due does a reviewer ask which ones are already there.
    const waited = pr({ files: risky.files, statusCheckRollup: [{ ...check('verify'), completedAt: ago(90) }, status('review/primary', 'SUCCESS')] });
    expect(dueWork({ open: [waited], notes }, lists, NOW, undefined, ['review-risky']).map((d) => d.why)).toEqual(['a late second opinion']);
    expect(asked).toBe(1);
  });
  it('sees an open package on every look, before the merged ones are read', () => {
    const open = [pr({ labels: [{ name: 'gate-ready' }], statusCheckRollup: [check('verify'), status('review/primary', 'SUCCESS')] })];
    expect(dueWork({ open, comments: [] }, lists, NOW, undefined, ['gate-batch']).map((d) => d.key)).toEqual([`10@${SHA}`]);
  });
  it('reads the inbox whole once, then only what changed', () => {
    const rest = (id, body, minutes, updated = minutes) => ({ id, body, created_at: ago(minutes), updated_at: ago(updated), author_association: 'MEMBER' });
    const asked = [];
    const answers = [[rest(1, 'one', 60), rest(2, 'two', 50)], [rest(2, 'two', 50), rest(3, 'three', 5)], [rest(1, 'one, edited', 60, 1), rest(3, 'three', 5)]];
    const read = inboxReader((since) => { asked.push(since); return answers.shift(); });
    expect(read().map((r) => r.body)).toEqual(['one', 'two']);
    expect(read().map((r) => r.body)).toEqual(['one', 'two', 'three']);
    expect(read().map((r) => r.body)).toEqual(['one, edited', 'two', 'three']);
    expect(asked).toEqual([null, ago(50), ago(5)]);
  });
  it('names a stopped deploy run once, and a requested page', () => {
    const seen = { open: [], merged: [], runs: [{ headSha: SHA, status: 'completed', conclusion: 'failure', databaseId: 1 }], comments: [c('PAGE REQUEST', 5)] };
    expect(dueWork(seen, lists, NOW).map((d) => d.key)).toEqual(['deploy-aaaaaaa', `page-${ago(5)}`]);
    const told = [c('OWNER id=deploy-aaaaaaa kind=deploy', 5), c('NOTIFIED id=deploy-aaaaaaa push=sent', 4)];
    expect(dueWork({ ...seen, comments: told }, lists, NOW)).toEqual([]);
  });
  const work = [{ task: 'review-risky', key: 'a', why: 'a' }];
  it('does not offer the same work again until half an hour has passed, and three times a day at most', () => {
    let memory = {};
    const offer = (now) => { const p = pickWork(work, memory, now); memory = p.memory; return p.start.length; };
    expect(offer(NOW)).toBe(1);
    expect(offer(NOW + 10 * 60000)).toBe(0);
    for (const n of [1, 2]) expect(offer(NOW + n * 31 * 60000)).toBe(1);
    expect(offer(NOW + 5 * 3600000)).toBe(0);
    expect(offer(NOW + 30 * 3600000)).toBe(1);
  });
  it('reads a memory file of another shape as empty, and drops what is over a day old', () => {
    for (const odd of [null, [], 3, { keys: { a: null } }, { keys: { a: { at: 'x', tries: 1 } } }]) expect(readMemory(odd, NOW)).toEqual({ keys: {} });
    expect(readMemory({ keys: { a: { at: NOW - 86400001, tries: 1 }, b: { at: NOW, tries: 1 } } }, NOW).keys).toEqual({ b: { at: NOW, tries: 1 } });
  });
  it('takes a question posted twice under one id as one piece of work', () => {
    const p = pickWork([...work, ...work], {}, NOW);
    expect(p.memory.keys['review-risky a'].tries).toBe(1);
  });
  it('counts only the heads one review pass takes, so the next ones are offered straight after', () => {
    const four = ['a', 'b', 'c', 'd'].map((key) => ({ task: 'review-routine', key, why: key }));
    const first = pickWork(four, {}, NOW);
    expect(first.start[0].why).toEqual(['a', 'b', 'c']);
    expect(pickWork(four, first.memory, NOW + 60000).start[0].why).toEqual(['d']);
  });
});
