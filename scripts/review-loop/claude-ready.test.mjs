import { describe, expect, it } from 'vitest';
import { auditMerges, classify, deployState, easternHalfDay, headState, inboxState, loopRunning, ownerNoteIds, parseList, reviewQueue, secondWatch } from './claude-ready.mjs';

const NOW = Date.parse('2026-12-21T12:00:00Z');
const ago = (minutes) => new Date(NOW - minutes * 60000).toISOString();
const SHA = 'a'.repeat(40);

const lists = {
  risky: parseList('# risky\nsrc/sim/\nsrc/**/types.ts\nREVIEW.md\n'),
  high: parseList('src/engine/\nsrc/scenes/home/   # looks\ndocs/DESIGN.md\n'),
  xhigh: parseList('src/sim/\n'),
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

describe('secondWatch', () => {
  const riskyFiles = [{ path: 'src/sim/world.ts' }];
  it('stays quiet while the second opinion is recent and the loop is writing its heartbeat', () => {
    const w = secondWatch([pr({ files: riskyFiles, statusCheckRollup: [check('verify'), status('review/second', 'PENDING', 20)] })], lists, NOW, { installed: true, stop: false, heartbeatMin: 3 });
    expect(w.paused).toBe(false);
  });
  it('flags a second opinion pending past its limit', () => {
    const w = secondWatch([pr({ files: riskyFiles, statusCheckRollup: [check('verify'), status('review/second', 'PENDING', 95)] })], lists, NOW, null);
    expect(w.flags).toHaveLength(1);
    expect(w.paused).toBe(true);
  });
  it('flags a claude/ head with no second opinion an hour after verify, and not a codex/ routine head', () => {
    const old = { ...check('verify'), completedAt: ago(70) };
    const w = secondWatch([pr({ number: 1, headRefName: 'claude/log', statusCheckRollup: [old] }), pr({ number: 2, statusCheckRollup: [old] })], lists, NOW, null);
    expect(w.flags.map((f) => f.pr)).toEqual([1]);
    expect(secondWatch([pr({ headRefName: 'claude/log', isCrossRepository: true, statusCheckRollup: [old] })], lists, NOW, null).flags).toEqual([]);
  });
  it('notes a resting loop: a STOP file or a heartbeat that has gone quiet', () => {
    expect(secondWatch([], lists, NOW, { installed: true, stop: true, heartbeatMin: 2 }).loopNotes).toHaveLength(1);
    expect(secondWatch([], lists, NOW, { installed: true, stop: false, heartbeatMin: 55 }).paused).toBe(true);
    expect(secondWatch([], lists, NOW, { installed: true, stop: false, heartbeatMin: 30 }).paused).toBe(false);
    expect(secondWatch([], lists, NOW, { installed: false, stop: false, heartbeatMin: null }).paused).toBe(false);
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
  it('reports a claude/ head merged without a second opinion only while the loop runs, and a second opinion that asked for changes', () => {
    const running = { installed: true, stop: false, heartbeatMin: 4 };
    expect(loopRunning(running)).toBe(true);
    expect(auditMerges([merged({ headRefName: 'claude/log' })], lists, NOW, 180, running)[0].departures).toHaveLength(1);
    expect(auditMerges([merged({ headRefName: 'claude/log' })], lists, NOW, 180, { ...running, stop: true })[0].departures).toEqual([]);
    expect(auditMerges([merged({ headRefName: 'claude/log' })], lists, NOW, 180)[0].departures).toEqual([]);
    const withSecond = merged({ statusCheckRollup: [check('verify'), status('review/primary', 'SUCCESS'), status('review/second', 'FAILURE')] });
    expect(auditMerges([withSecond], lists, NOW, 180)[0].departures).toEqual(['review/second was failure']);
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
    ]);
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
  it('collects the ids of owner notes already posted, from trusted authors only', () => {
    const ids = ownerNoteIds([c('OWNER id=deploy-abc1234 kind=deploy', 9), c('OWNER id=second-2026-12-21-am kind=second', 8, 'NONE'), c('ANSWER lane=A id=A1', 7)]);
    expect([...ids]).toEqual(['deploy-abc1234']);
  });
  it('skips a marker line whose id or lane is empty', () => {
    const rows = [c('QUESTION lane= id=A1', 9), c('QUESTION lane=A id= item=A1', 8), c('OWNER id= kind=deploy', 7)];
    expect(inboxState(rows, NOW)).toEqual({ questions: [], notes: [], pages: [] });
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
