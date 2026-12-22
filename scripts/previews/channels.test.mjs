import { describe, expect, it } from 'vitest';
import { chooseChannels, easternDate, parseKeepLines, prOfChannel, run } from './channels.mjs';

const NOW = Date.parse('2026-12-21T12:00:00Z');
const hoursAgo = (hours) => new Date(NOW - hours * 3600000).toISOString();

const channel = (id) => ({ name: `projects/demo/sites/demo/channels/${id}` });
const closed = (hours, over = {}) => ({ state: 'closed', merged_at: null, closed_at: hoursAgo(hours), labels: [], ...over });
const merged = (hours, over = {}) => closed(hours, { merged_at: hoursAgo(hours), ...over });
const open = { state: 'open', merged_at: null, closed_at: null, labels: [] };
const gateReady = { labels: [{ name: 'contract' }, { name: 'gate-ready' }] };
const comment = (body, association = 'OWNER', login = 'visitor') => ({ body, author_association: association, user: { login } });

/** The made-up inventory: every kind of channel the sweep can meet, with what should happen. */
const INVENTORY = [
  { id: 'live', action: 'keep', reason: 'not a pull request preview' },
  { id: 'phone-check', action: 'keep', reason: 'not a pull request preview' },
  { id: 'old-pr10-codex-topic', action: 'keep', reason: 'not a pull request preview' },
  { id: 'pr10', action: 'keep', reason: 'not a pull request preview' },
  { id: 'pr10-codex-topic', pull: merged(1), action: 'remove', reason: 'merged' },
  { id: 'pr10-codex-topic-renamed', pull: merged(1), action: 'remove', reason: 'merged' },
  { id: 'pr11-codex-other', pull: closed(1), action: 'remove', reason: 'closed without merging' },
  { id: 'pr12-claude-open', pull: open, action: 'keep', reason: 'open' },
  { id: 'pr13-codex-look', pull: merged(47, gateReady), action: 'keep', reason: 'gate-ready' },
  { id: 'pr14-codex-look', pull: merged(49, gateReady), action: 'remove', reason: 'merged' },
  { id: 'pr15-codex-kept', pull: merged(90), action: 'keep', reason: 'keep line through 2026-12-21' },
  { id: 'pr16-codex-expired', pull: merged(90), action: 'remove', reason: 'merged' },
  { id: 'pr17-codex-malformed', pull: merged(90), action: 'remove', reason: 'merged' },
  { id: 'pr18-codex-visitor', pull: merged(90), action: 'remove', reason: 'merged' },
  { id: 'pr19-codex-unread', action: 'keep', reason: 'could not be read' },
];
const COMMENTS = [
  comment('KEEP-PREVIEW pr=15 until=2026-12-21\r\nThe review page links to it.', 'COLLABORATOR'),
  comment('KEEP-PREVIEW pr=16 until=2026-12-20'),
  comment('KEEP-PREVIEW pr=17 until=2026-12-32'),
  comment('KEEP-PREVIEW pr=17 until=2026-02-30'),
  comment('KEEP-PREVIEW pr=17 until=tomorrow'),
  comment('KEEP-PREVIEW pr=17 until=2026-12-30 please'),
  comment('Please note:\nKEEP-PREVIEW pr=17 until=2026-12-30'),
  comment('KEEP-PREVIEW pr=18 until=2026-12-30', 'NONE'),
  comment('KEEP-PREVIEW pr=18 until=2026-12-30', 'CONTRIBUTOR'),
];
const channels = INVENTORY.map((row) => channel(row.id));
const pulls = new Map(INVENTORY.filter((row) => row.pull).map((row) => [prOfChannel(row.id), row.pull]));
const choose = (over = {}) => chooseChannels({ channels, pulls, keepLines: parseKeepLines(COMMENTS), now: NOW, ...over });

describe('chooseChannels', () => {
  it.each(INVENTORY)('chooses $action for $id', ({ id, action, reason }) => {
    const row = choose().find((r) => r.id === id);
    expect(row.action).toBe(action);
    expect(row.reason).toContain(reason);
  });
  it('answers for every channel, in the order given', () => {
    expect(choose().map((r) => r.id)).toEqual(INVENTORY.map((r) => r.id));
  });
  it('keeps a gate-ready preview up to two full days after closing', () => {
    const at = (hours) => choose({ channels: [channel('pr13-codex-look')], now: Date.parse(pulls.get(13).closed_at) + hours * 3600000 })[0].action;
    expect(at(47.99)).toBe('keep');
    expect(at(48)).toBe('remove');
  });
  it('keeps a preview whose facts are incomplete', () => {
    const one = (pull) => choose({ channels: [channel('pr30-topic')], pulls: new Map([[30, pull]]) })[0].action;
    expect(one({})).toBe('keep');
    expect(one({ ...closed(1), closed_at: null, ...gateReady })).toBe('keep');
    expect(one({ ...merged(90), labels: undefined })).toBe('keep');
  });
  it('honours a keep line through the end of its day in New York, in winter and in summer', () => {
    const at = (until, now) => choose({ channels: [channel('pr15-codex-kept')], keepLines: [{ pr: 15, until }], now: Date.parse(now) })[0].action;
    expect(at('2026-12-21', '2026-12-22T04:59:59Z')).toBe('keep');
    expect(at('2026-12-21', '2026-12-22T05:00:00Z')).toBe('remove');
    expect(at('2026-07-04', '2026-07-05T03:59:59Z')).toBe('keep');
    expect(at('2026-07-04', '2026-07-05T04:00:00Z')).toBe('remove');
  });
  it('uses the furthest day when a pull request has several keep lines', () => {
    const keepLines = [{ pr: 15, until: '2026-12-24' }, { pr: 15, until: '2026-12-20' }];
    expect(choose({ channels: [channel('pr15-codex-kept')], keepLines })[0].reason).toContain('2026-12-24');
  });
});

describe('easternDate', () => {
  it('gives the calendar day in New York', () => {
    expect(easternDate(Date.parse('2026-12-22T03:00:00Z'))).toBe('2026-12-21');
  });
});

describe('run', () => {
  /** Stands in for gh and firebase-tools, and notes what was asked of them. */
  const world = ({ staying = [], unreadable = [], comments = [COMMENTS.slice(0, 2), COMMENTS.slice(2)], permission = () => 'read' } = {}) => {
    const asked = [];
    const removed = [];
    const lines = [];
    const tools = {
      now: NOW,
      log: (line) => lines.push(line),
      gh: (args) => {
        asked.push(args[1]);
        const who = /\/collaborators\/([^/]+)\/permission$/.exec(args[1]);
        if (who) return { permission: permission(who[1]) };
        const pr = /\/pulls\/(\d+)$/.exec(args[1]);
        if (!pr) {
          if (unreadable.includes('comments')) throw new Error('not reachable');
          return comments;
        }
        if (!pulls.has(Number(pr[1]))) throw new Error('not reachable');
        return pulls.get(Number(pr[1]));
      },
      firebase: (args) => {
        if (args[0] === 'hosting:channel:list') return { channels };
        expect(args[0]).toBe('hosting:channel:delete');
        if (staying.includes(args[1])) throw new Error('try again later');
        removed.push(args[1]);
        return undefined;
      },
    };
    return { asked, removed, lines, tools };
  };
  const chosen = INVENTORY.filter((r) => r.action === 'remove').map((r) => r.id);

  it('only lists unless asked to remove', () => {
    const w = world();
    expect(run([], w.tools)).toBe(0);
    expect(w.removed).toEqual([]);
    for (const { id } of INVENTORY) expect(w.lines.join('\n')).toContain(id);
  });
  it('removes exactly the chosen ids with --delete', () => {
    const w = world();
    expect(run(['--delete'], w.tools)).toBe(0);
    expect(w.removed).toEqual(chosen);
  });
  it('carries on when one removal does not succeed, and says so with its exit code', () => {
    const w = world({ staying: [chosen[0]] });
    expect(run(['--delete'], w.tools)).toBe(1);
    expect(w.removed).toEqual(chosen.slice(1));
    expect(w.lines.join('\n')).toContain('try again later');
  });
  it('looks only at one pull request with --pr', () => {
    const w = world();
    expect(run(['--delete', '--pr', '10'], w.tools)).toBe(0);
    expect(w.removed).toEqual(['pr10-codex-topic', 'pr10-codex-topic-renamed']);
    expect(w.asked.filter((path) => path.includes('/pulls/'))).toHaveLength(1);
  });
  it('removes nothing when the pull request number is empty, or an option is unknown', () => {
    for (const argv of [['--delete', '--pr', ''], ['--delete', '--pr', '1x'], ['--delete', '--pull=10']]) {
      const w = world();
      expect(() => run(argv, w.tools)).toThrow();
      expect(w.removed).toEqual([]);
    }
  });
  it('trusts a keep line by someone who may write here, whatever association GitHub shows', () => {
    // A private member reads as CONTRIBUTOR to the workflow's own token.
    const line = [[comment('KEEP-PREVIEW pr=10 until=2026-12-30', 'CONTRIBUTOR', 'someone')]];
    const removedWith = (permission) => {
      const w = world({ comments: line, permission });
      run(['--delete', '--pr', '10'], w.tools);
      return w.removed;
    };
    for (const p of ['admin', 'maintain', 'write']) expect(removedWith(() => p), p).toEqual([]);
    for (const p of ['read', 'none']) expect(removedWith(() => p), p).toHaveLength(2);
    expect(removedWith(() => { throw new Error('not reachable'); })).toEqual([]);
  });
  it('reads several keep lines from the top of one comment, and none after another line', () => {
    const body = ['KEEP-PREVIEW pr=10 until=2026-12-30', 'KEEP-PREVIEW pr=11 until=2026-12-30', 'For the phone check.', 'KEEP-PREVIEW pr=14 until=2026-12-30'].join('\n');
    expect(parseKeepLines([comment(body)]).map((l) => l.pr)).toEqual([10, 11]);
  });
  it('asks about an author once, and only for a valid keep line', () => {
    const keep = comment('KEEP-PREVIEW pr=10 until=2026-12-30', 'CONTRIBUTOR', 'someone');
    const w = world({ comments: [[keep, keep, comment('A plain note', 'NONE', 'visitor')]] });
    run([], w.tools);
    expect(w.asked.filter((path) => path.includes('/collaborators/'))).toHaveLength(1);
  });
  it('removes nothing when the comments come back in another shape', () => {
    for (const comments of [{ message: 'x' }, [{ message: 'x' }]]) {
      const w = world({ comments });
      expect(() => run(['--delete'], w.tools)).toThrow('could not be read');
      expect(w.removed).toEqual([]);
    }
  });
  it('removes nothing when the keep lines cannot be read', () => {
    const w = world({ unreadable: ['comments'] });
    expect(() => run(['--delete'], w.tools)).toThrow('not reachable');
    expect(w.removed).toEqual([]);
  });
});
