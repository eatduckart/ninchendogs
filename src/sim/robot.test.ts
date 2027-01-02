/**
 * The robot player (robot.ts) at work: a short run for every pull request, a proof that each rule sees
 * what it is there for, and a long run read from the environment.
 *
 *   ROBOT_SEED      the first seed; setting it plays the long run instead of the short one
 *   ROBOT_SWITCHES  today, december, jan3, all, each or key=option, one on top of another with +, several with commas (today).
 *                   The January set is today's game since 2026-12-31. A line from before that plays again with
 *                   december where it says today or dec24, and with december+key=option where it names one switch.
 *                   The close view is today's since 2027-01-02. A line from between the two dates plays again with
 *                   +home.closeUp=room on top
 *   ROBOT_MINUTES   real minutes to go on for, a new seed each session (0: one session)
 *   ROBOT_SESSION   seconds of play in a session (600)
 *
 * To measure again after a correction, play for a while from any seed and read the table it prints:
 *   ROBOT_SEED=1 ROBOT_SWITCHES=today,december,all,each ROBOT_MINUTES=20 npx vitest run src/sim/robot.test.ts --reporter=verbose
 */
import { describe, expect, it, vi } from 'vitest';
import type { DogId } from '../dogs/types';
import type { Save } from '../save/types';
import { emptySave } from '../save/schema';
import { RELEASE_SWITCHES } from '../config/gates';
import { RELEASE_SET } from '../dev/releaseSet';
import { applyEvents } from '../save/apply';
import * as camera from '../scenes/home/camera';
import { report, RULES, robotHome, robotPlayer, robotRun, SINGLES, startRobot, switchesFor, type Rule, type Step } from './robot';
import { ROOM_CASES, roomSwitches } from './robotFixtures';
import type { Mind, Routine, SimDog, SimWorld } from './state';
import { runFor } from './testing';
import { VIEW_ASPECT } from './tossPath';
import { SIM_HZ, WANT_CAP, type Intent, type SimEvent } from './types';
import { createWorld, stepWorld } from './world';

const node = (globalThis as unknown as { process: { env: Readonly<Record<string, string | undefined>>; hrtime: { bigint(): bigint } } }).process;
const { ROBOT_SEED, ROBOT_SWITCHES = 'today', ROBOT_MINUTES = '0', ROBOT_SESSION = '600' } = node.env;
const number = (name: string, text: string): number => {
  const v = Number(text);
  if (!Number.isFinite(v) || v < 0) throw new Error(`${name} is a number, zero or more.`);
  return v;
};

describe.skipIf(ROBOT_SEED !== undefined)('a short run keeps the rules', () => {
  it.each(['today', 'december', 'all'])('with the switches at %s', (switches) => {
    const lines = [1, 2, 3].flatMap((seed) => report(robotRun({ seed, switches, seconds: 420 })));
    expect(lines).toEqual([]);
  }, 60_000);

  it('plays the January set in its own home: the wider room, most often with pieces in it', () => {
    expect(switchesFor('jan3', 1).values).toEqual({ ...switchesFor('today', 1).values, ...RELEASE_SET });
    const homes = [1, 2, 3].map((seed) => robotHome(seed, switchesFor('jan3', seed).values).ctx.layout);
    expect(homes.every((home) => home.roomHalfWidth === 2)).toBe(true);
    expect(homes.some((home) => home.placed?.length)).toBe(true);
  });

  it('plays the home from before the January set under a name of its own', () => {
    const { values } = switchesFor('december', 1);
    expect(values).toEqual({ ...switchesFor('today', 1).values, ...Object.fromEntries(
      RELEASE_SWITCHES.filter((sw) => sw.key in RELEASE_SET).map((sw) => [sw.key, sw.provisional]),
    ) });
    const homes = [1, 2, 3].map((seed) => robotHome(seed, values).ctx.layout);
    expect(homes.map((home) => [home.roomHalfWidth, home.placed?.length ?? 0])).toEqual([[1.7, 0], [1.7, 0], [1.7, 0]]);
  });

  it('with each switch on its own, a new one each seed', () => {
    const lines = SINGLES.flatMap((_, seed) => report(robotRun({ seed, switches: 'each', seconds: 60 })));
    expect(lines).toEqual([]);
  }, 60_000);

  it.each(ROOM_CASES)('fits the view to the selected plan with $name', (choice) => {
    const homes = [1, 2, 3].map((seed) => robotHome(seed, roomSwitches(choice, seed).values));
    for (const { ctx } of homes) expect(ctx.layout.roomHalfWidth).toBe(choice.halfWidth);
    // The name in a finding's line plays the same switches again.
    expect(choice.name.split(',')).toHaveLength(1);
    if (choice.name === 'all+home.room=today') expect(roomSwitches(choice, 1).values).toEqual({ ...switchesFor('all', 1).values, 'home.room': 'today' });
    if (choice.name.startsWith('all')) expect(homes.some(({ ctx }) => ctx.layout.placed?.length)).toBe(true);

    const follow = vi.spyOn(camera, 'followFraming');
    try {
      const { ctx, roster } = homes[0]!;
      const play = robotPlayer(1, ctx, roster);
      runFor(createWorld(ctx, { seed: 1, roster }), ctx, 180, play);
      expect(follow.mock.calls.some(([, , aspect]) => aspect !== VIEW_ASPECT)).toBe(true);
      for (const [near, far, aspect, layout] of follow.mock.calls) {
        expect(layout).toBe(ctx.layout);
        expect(near).toEqual(camera.fitNearFraming(aspect, layout));
        expect(far).toEqual(camera.fitFarFraming(aspect, layout));
      }
    } finally {
      follow.mockRestore();
    }
  });

  it('and the same seed gives the same run twice', () => {
    const play = () => {
      const run = robotRun({ seed: 9, switches: 'all', seconds: 90 });
      return JSON.stringify([run.world, run.save, [...run.worst]]);
    };
    const first = play();
    expect(play()).toBe(first);
    expect(JSON.stringify(robotRun({ seed: 10, switches: 'all', seconds: 90 }).world)).not.toBe(JSON.stringify(robotRun({ seed: 9, switches: 'all', seconds: 90 }).world));
  });
});

// --- Each rule sees what it is there for ---

const HOME_NOW = robotHome(1, switchesFor('today', 1).values);
const { ctx, roster } = HOME_NOW;
const [one, two] = roster as [DogId, DogId];
const START = createWorld(ctx, { seed: 1, roster }) as SimWorld;
const KEPT: Save = applyEvents(emptySave('robot', 'robot', 0), [{ kind: 'care', dog: two, what: 'meal' }], 0);

/** What one step changes: the second dog, its mind, the room, or what was sent and heard. */
interface Change {
  readonly dog?: Partial<SimDog>;
  readonly mind?: Partial<Mind>;
  readonly routine?: Routine;
  readonly world?: Partial<SimWorld>;
  readonly events?: readonly SimEvent[];
  readonly sent?: readonly Intent[];
  readonly after?: Save;
}

/** The largest reading a rule gives over steps made by hand, `change` applied to each world in turn. */
function readings(rule: Rule, change: (i: number) => Change, steps: number): number {
  const read = rule.follow();
  const at = (i: number): SimWorld => {
    const { dog, mind, routine, world } = change(i);
    const d = START.dogs[two]!;
    const idle: Routine = { kind: 'idle', until: i / SIM_HZ + 1 };
    return {
      ...START, t: i / SIM_HZ, tick: i,
      dogs: { [one]: { ...START.dogs[one]!, mind: { ...START.dogs[one]!.mind, routine: idle } }, [two]: { ...d, ...dog, mind: { ...d.mind, routine: routine ?? idle, ...mind } } },
      ...world,
    };
  };
  let most = -Infinity, prev = at(0);
  for (let i = 1; i <= steps; i++) {
    const next = at(i), { events = [], sent = [], after = KEPT } = change(i);
    const s: Step = { prev, next, events, sent, ctx, before: KEPT, after };
    read(s, (value) => {
      if (!(value <= most)) most = value;
    });
    prev = next;
  }
  return most;
}

const dogAt = (x: number, z: number, heading = 0): Change => ({ dog: { pos: { x, z }, heading } });
const beside = START.dogs[one]!.pos;
/** Moments a second apart: `on` for one step, then something else. */
const now = (i: number, on: Change, off: Change = {}): Change => (i % SIM_HZ === 1 ? on : off);
const water: Routine = { kind: 'water', stage: 'go', started: false, stageUntil: 0, until: 9e9 };
const food: Routine = { kind: 'food', stage: 'eat', stageUntil: 0, until: 9e9 };
const coming: Routine = { kind: 'player', stage: 'go', called: true, stageUntil: 0, until: 9e9 };
const ball = { pos: { x: 0, z: 0 }, heldBy: null, inFlight: null } as const;
const FAR = { from: { x: 0, z: 0 }, to: { x: 1, z: 0 }, startedAt: 0, duration: 9e9, height: 0, arc: 1 };
const twice = (w: SimWorld): SimWorld['dogs'] => ({ [one]: { ...w.dogs[one]!, mind: { ...w.dogs[one]!.mind, routine: food } }, [two]: { ...w.dogs[two]!, mind: { ...w.dogs[two]!.mind, routine: food } } });

/** For every rule, steps that do not keep it. */
const NOT_KEPT: Readonly<Record<string, (i: number) => Change>> = {
  'everyone stays home': (i) => (i < 5 ? {} : { world: { order: [one] } }),
  'positions and headings are numbers': () => dogAt(NaN, 0),
  'on the floor of the room': () => dogAt(2, 0),
  'clear of the walls': () => dogAt(0, -1.4, Math.PI),
  'clear of the furniture': () => dogAt(-0.2, -1),
  'bodies apart': () => dogAt(beside.x + 0.1, beside.z),
  'heads apart': () => dogAt(beside.x + 0.1, beside.z),
  'coats apart': () => dogAt(beside.x, beside.z),
  'moves no faster than a trot': (i) => dogAt(i * 0.02, 0),
  'turns calmly': (i) => dogAt(0, 0, i * 0.1),
  'moods are approved ones': () => ({ dog: { mood: 'shy' } }),
  'wants stay mild': () => ({ dog: { wants: { ...START.dogs[two]!.wants, play: WANT_CAP + 0.01 } } }),
  'wants rise only with play': (i) => ({ dog: { wants: { ...START.dogs[two]!.wants, play: i * 0.001 } } }),
  'earned counts only grow': () => ({ after: emptySave('robot', 'robot', 0) }),
  'each toy with one dog at most': () => ({ dog: { holding: 'ball' }, world: { toys: { ball: { ...ball, heldBy: one } } } }),
  'toys can always be played with': (i) => ({ world: { toys: { ball: { ...ball, heldBy: i % 2 ? two : null } } } }),
  'toys rest within reach': () => ({ world: { toys: { ball: { ...ball, pos: { x: 0, z: 2 } } } } }),
  'toys come down': () => ({ world: { toys: { ball: { ...ball, inFlight: FAR } } } }),
  'bowls between empty and full': () => ({ world: { bowls: { food: 'kibble', foodLeft: 1, water: -0.1 } } }),
  'one dog at a bowl': () => ({ world: { dogs: twice(START) } }),
  'a call is answered': (i) => ({ routine: coming, sent: i === 1 ? [{ kind: 'call', dog: two }] : [] }),
  'a called dog comes': (i) => now(i, { sent: [{ kind: 'call', dog: two }] }),
  'a toss is answered': (i) => ({
    sent: i === 1 ? [{ kind: 'toss-toy', toy: 'ball', to: { x: 0, z: 0 } }] : [],
    world: { toys: { ball: { ...ball, asked: { to: { x: 0, z: 0 }, camera: null, tryAt: 0, until: null } } } },
  }),
  'no toss goes without a word': (i) => ({ sent: i === 1 ? [{ kind: 'toss-toy', toy: 'ball', to: { x: 0, z: 0 } }] : [] }),
  'a serving is enjoyed': (i) => ({ routine: { ...food, stage: 'go' }, sent: i === 1 ? [{ kind: 'serve-food', food: 'kibble' }] : [] }),
  'a serving is not let be': (i) => now(i, { routine: food, sent: [{ kind: 'serve-food', food: 'kibble' }] }),
  'trips to the water end in a sip': (i) => now(i, { routine: water }),
  'a stroke is answered at once': () => ({ sent: [{ kind: 'pet', dog: two, region: 'back', phase: 'start', strokeSpeed: 100 }] }),
  'one routine at a time ends': () => ({ routine: { kind: 'sniff', until: 9e9 } }),
  'no routine runs past its end': () => ({ routine: { kind: 'sniff', until: 0.5 } }),
  'a toy is set down again': () => ({ dog: { holding: 'ball' } }),
  'held up on the way': (i) => ({ mind: { stuck: { goal: ball.pos, from: ball.pos, seconds: i / SIM_HZ } } }),
  'held in a turn': (i) => ({ mind: { turnHeldFor: i / SIM_HZ } }),
  'never walks on the spot': () => ({ dog: { action: 'walk' } }),
  'one-shots end': () => ({ mind: { body: { until: 9e9, contactAt: 0, gesture: 'greet', queue: [] } } }),
  'one-shots get their turn': () => ({ mind: { body: { until: 0, contactAt: 0, gesture: null, queue: ['drop'] } } }),
  'sitting down and getting up end': () => ({ dog: { posture: 'sit', posturePhase: 'enter' } }),
  'a stroke ends when the hand lifts': () => ({ dog: { petting: { region: 'back', since: 0 } }, mind: { petInputAt: 0 } }),
  'standing still facing away': () => dogAt(0, 0, Math.PI),
  'gets somewhere when it steps': (i) => ({ dog: { pos: { x: 0.01 * (i % 2), z: 0 }, speed: 0.3 } }),
  'moves on before long': () => ({}),
  'rests facing the room': () => ({ dog: { posture: 'lie', posturePhase: 'hold', heading: Math.PI } }),
  'actions are ones the pack has': () => ({ dog: { action: 'carry_away' as SimDog['action'] } }),
};

describe.skipIf(ROBOT_SEED !== undefined)('each rule', () => {
  it.each(RULES.map((r) => [r.name, r] as const))('sees when it is not kept: %s', (name, rule) => {
    const change = NOT_KEPT[name];
    expect(change, 'steps that do not keep it').toBeDefined();
    // The quiet room keeps it; the changed steps do not. A ceiling in seconds needs that long and a little more.
    const steps = Math.max(20, rule.unit.startsWith('s') || rule.unit.includes('ten minutes') ? (rule.ceiling + 2) * SIM_HZ : 0);
    expect(readings(rule, () => ({}), 60)).toBeLessThanOrEqual(rule.ceiling);
    expect(readings(rule, change!, steps)).toBeGreaterThan(rule.ceiling);
    // A ceiling stands at the measured play or a little above it.
    expect(rule.ceiling).toBeGreaterThanOrEqual(rule.worst);
  });

  it('is found in a whole run by its seed, its step and the dog, with a line to play it again', () => {
    const moreThanMild: typeof stepWorld = (w, intents, c) => {
      const next = stepWorld(w, intents, c) as SimWorld;
      const id = next.order[1]!;
      return next.tick < 1234 ? next : { ...next, dogs: { ...next.dogs, [id]: { ...next.dogs[id]!, wants: { ...next.dogs[id]!.wants, play: 0.9 } } } };
    };
    const run = robotRun({ seed: 1, switches: 'jan3', seconds: 30, step: moreThanMild });
    const lines = report(run);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/^robot: seed 1, switches jan3, step 1234 \(20\.6 s\), the second dog: "wants stay mild" read 0\.2 outside, at most 0 expected \(.+\)\. Play it again: ROBOT_SEED=1 ROBOT_SWITCHES=jan3 ROBOT_SESSION=30 npx vitest run src\/sim\/robot\.test\.ts$/);
    expect(lines[1]).toContain('"wants rise only with play"');
    for (const pack of ctx.packs.values()) expect(lines.join(' ').toLowerCase()).not.toContain(pack.name.toLowerCase());
  });

  it('and a step that does not finish is found the same way', () => {
    const run = robotRun({ seed: 4, switches: 'today', seconds: 5, step: (w, intents, c) => {
      if (w.tick === 100) throw new Error('not this step');
      return stepWorld(w, intents, c);
    } });
    expect(run.played).toBe(100);
    expect(report(run)).toEqual([expect.stringMatching(/seed 4, .*step 101 .*"every step finishes" read 1 step, at most 0 expected \(Error: not this step\)/)]);
  });
});

// --- The long run ---

describe.runIf(ROBOT_SEED !== undefined)('a long run keeps the rules', () => {
  const minutes = number('ROBOT_MINUTES', ROBOT_MINUTES), session = number('ROBOT_SESSION', ROBOT_SESSION);
  /** Lets the test runner breathe between stretches of play. */
  const breathe = () => new Promise<void>((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(null);
  });

  it('from the seed it was given', async () => {
    const first = number('ROBOT_SEED', ROBOT_SEED ?? '0'), sets = ROBOT_SWITCHES.split(',');
    const until = node.hrtime.bigint() + BigInt(Math.round(minutes * 60e9));
    const worst = new Map<string, { readonly value: number; readonly seed: number; readonly switches: string }>();
    const found = new Map<string, string[]>();
    let sessions = 0, steps = 0;
    do {
      const seed = first + sessions;
      const robot = startRobot({ seed, switches: sets[sessions % sets.length] as string, seconds: session });
      while (robot.more(20 * SIM_HZ * 60)) await breathe();
      const run = robot.result();
      sessions++;
      steps += run.played;
      for (const [rule, { value }] of run.worst) if (!(value <= (worst.get(rule)?.value ?? -Infinity))) worst.set(rule, { value, seed, switches: run.switches });
      const lines = report(run);
      run.findings.forEach((f, i) => found.set(f.rule, [...(found.get(f.rule) ?? []), lines[i] as string]));
      await breathe();
    } while (node.hrtime.bigint() < until);

    const read = (v: number): string => String(Number(v.toPrecision(3)));
    console.info([
      `robot: ${sessions} sessions from seed ${first}, ${(steps / SIM_HZ / 3600).toFixed(1)} hours of play, switches ${ROBOT_SWITCHES}: ${found.size === 0 ? 'every rule kept.' : `${found.size} to look at.`}`,
      ...[...found.values()].flatMap((lines) => [...lines.slice(0, 3), ...(lines.length > 3 ? [`robot: and ${lines.length - 3} more sessions like it.`] : [])]),
      'robot:', 'robot: | Rule | Largest reading | Ceiling | Unit | Seed |', 'robot: |---|---|---|---|---|',
      ...RULES.flatMap((r) => {
        const w = worst.get(r.name);
        return w ? [`robot: | ${r.name} | ${read(w.value)} | ${read(r.ceiling)} | ${r.unit} | ${w.seed} (${w.switches}) |`] : [];
      }),
    ].join('\n'));
    expect([...found.keys()]).toEqual([]);
  }, minutes * 60_000 + 30 * 60_000);
});
