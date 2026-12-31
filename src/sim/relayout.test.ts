import { describe, expect, it } from 'vitest';
import { ITEM_IDS } from '../game/ids';
import type { PieceId } from '../game/items';
import { applyEvents } from '../save/apply';
import { emptySave } from '../save/schema';
import type { Save } from '../save/types';
import { arrange, buildLayout, clearNow, offers, type Company } from '../scenes/home/arrangement';
import { HOME, type HomeLayout } from '../scenes/home/layout';
import { distance } from './math';
import { relayout, occupants } from './relayout';
import { draws, report, robotHome, robotPlayer, switchesFor, watchRules } from './robot';
import type { Mind, Routine, SimDog, SimWorld } from './state';
import { fakeContext, fakePack } from './testing';
import { SIM_HZ, type SimContext } from './types';
import { createWorld, stepWorld } from './world';

const on = { 'home.arrange': 'on' } as const;
const owned = Object.fromEntries(ITEM_IDS.map((id) => [id, { count: 3 }]));

/** Plays the robot's session while pieces come out, move, turn and go back into storage. */
function rearranged(seed: number, seconds: number, every: number) {
  const home = robotHome(seed, { ...switchesFor('dec24', seed).values, 'home.arrange': 'off' });
  let ctx: SimContext = { ...home.ctx, features: { ...home.ctx.features, ...on } };
  const play = robotPlayer(seed, ctx, home.roster), watch = watchRules();
  const { draw, pick } = draws(seed, 'robot:rearranging');
  const radii = [...ctx.packs.values()].map((p) => p.radius);
  let world = createWorld(ctx, { seed, roster: home.roster }) as SimWorld;
  let save: Save = emptySave('robot', 'robot', 0), changes = 0, waits = 0;
  for (let i = 0; i < seconds * SIM_HZ; i++) {
    if (i > 0 && i % Math.round(every * SIM_HZ) === 0) {
      const live: Company = { owned, radii, current: ctx.layout, ...occupants(world, ctx.packs) };
      const now = ctx.layout.placed ?? [];
      const plans = now.length > 0 && draw() < 0.4
        ? [now.filter((p) => p !== pick(now))]
        : (() => {
            const piece = pick<PieceId>([...ITEM_IDS, 'bed-2']);
            return offers(HOME, { piece, copy: 1, turns: pick([0, 1, 2, 3] as const) }, { owned, radii, current: ctx.layout })
              .filter((o) => clearNow(HOME, o, live) === null).map((o) => o.placed);
          })();
      const check = plans.length > 0 ? arrange(HOME, pick(plans), live) : null;
      if (check?.ok) {
        const from = ctx.layout;
        ctx = { ...ctx, layout: check.layout };
        world = relayout(world, from, ctx) as SimWorld;
        changes++;
      } else waits++;
    }
    const sent = play(world), next = stepWorld(world, sent, ctx) as SimWorld;
    const after = applyEvents(save, next.events, 0);
    watch.see({ prev: world, next, events: next.events, sent, ctx, before: save, after });
    world = next;
    save = after;
  }
  return { changes, waits, findings: watch.findings, world, lines: report({ seed, switches: 'dec24', seconds, findings: watch.findings, world }) };
}

describe('changing the floor plan while play goes on', () => {
  it.each([1, 2, 3, 4, 5, 6])('keeps every rule while pieces move about, run %i', (seed) => {
    const run = rearranged(seed, 240, 7);
    expect(run.lines).toEqual([]);
    expect(run.changes).toBeGreaterThan(10);
  }, 60_000);

  const packs = [fakePack('dog-a'), fakePack('dog-b')];
  const start = fakeContext(packs, { features: on });
  const world = createWorld(start, { seed: 5, roster: ['dog-a', 'dog-b'] }) as SimWorld;
  const withRoutine = (routine: Routine, patch: Partial<SimDog> = {}, mind: Partial<Mind> = {}): SimWorld => {
    const dog = world.dogs['dog-a']!;
    return { ...world, dogs: { ...world.dogs, 'dog-a': { ...dog, ...patch, mind: { ...dog.mind, ...mind, routine } } } };
  };
  const box = { piece: 'linen-box', copy: 1, cell: { x: 4, z: 3 }, turns: 0 } as const;
  const layout = buildLayout(HOME, [box], { owned, radii: [0.2, 0.2] }, on);
  const ctx = { ...start, layout };
  const covered = { x: 1.2, z: 0.8 };
  const after = (w: SimWorld, from: HomeLayout = HOME) => (relayout(w, from, ctx) as SimWorld).dogs['dog-a']!;

  it('leaves the world as it is when the plan did not change', () => {
    expect(relayout(world, HOME, start)).toBe(world);
  });

  it('lets a dog choose again when the place it was going is taken, and only then', () => {
    expect(layout.placed).toEqual([box]);
    const going = (goal: typeof covered): Routine => ({ kind: 'wander', goal, then: 'look', until: 12 });
    const free = going({ x: 0.2, z: 0.3 });
    expect(after(withRoutine(free)).mind.routine).toEqual(free);
    const w = withRoutine(going(covered));
    expect(after(w).mind.routine).toEqual({ kind: 'idle', until: w.t });
    // Everything else about both dogs, the toys and the time carries on.
    const next = relayout(w, HOME, ctx) as SimWorld;
    expect(next.dogs['dog-b']!.mind.routine).toBe(w.dogs['dog-b']!.mind.routine);
    expect({ ...next, dogs: null }).toEqual({ ...w, dogs: null });
    const { mind: _a, ...body } = next.dogs['dog-a']!;
    const { mind: _b, ...was } = w.dogs['dog-a']!;
    expect(body).toEqual(was);
  });

  it('keeps a settled rest, and a nap on the way to a bed that stands where it did', () => {
    const rest = (goal: typeof covered, settledAt: number | null): Routine =>
      ({ kind: 'rest', posture: 'nap', goal, facing: 0, hold: 20, settledAt, until: 40 });
    const settled = rest(covered, 1);
    expect(after(withRoutine(settled)).mind.routine).toEqual(settled);
    const bed = HOME.spots['bed-2'], toBed = rest({ x: bed.x, z: bed.z }, null);
    expect(after(withRoutine(toBed)).mind.routine).toEqual(toBed);
    const moved = buildLayout(HOME, [{ piece: 'bed-2', copy: 1, cell: { x: 2, z: 1 }, turns: 0 }], { radii: [0.2] }, on);
    expect(moved.spots['bed-2']).not.toEqual(bed);
    const next = relayout(withRoutine(toBed), HOME, { ...start, layout: moved }) as SimWorld;
    expect(next.dogs['dog-a']!.mind.routine.kind).toBe('idle');
  });

  it('goes on with a toy game from where the dog is, the toy still in its mouth', () => {
    const slip: Routine = {
      kind: 'toy', toy: 'ball', stage: 'slip', toPlayer: false, detour: null, points: [covered], leg: 0, teased: false, stageUntil: 0, until: 20,
    };
    const w = { ...withRoutine(slip, { holding: 'ball' }), toys: { ball: { pos: world.dogs['dog-a']!.pos, heldBy: 'dog-a', inFlight: null } } };
    const next = relayout(w, HOME, ctx) as SimWorld;
    expect(next.dogs['dog-a']!.mind.routine).toMatchObject({ kind: 'toy', stage: 'slip', points: [] });
    const step = stepWorld(next, [], ctx) as SimWorld;
    expect(step.dogs['dog-a']).toMatchObject({ holding: 'ball', mind: { routine: { kind: 'toy', stage: 'play' } } });
  });

  it('keeps the whole of a standing dog clear, nose to tail', () => {
    const dog = { ...world.dogs['dog-a']!, pos: { x: 0.75, z: 0.8 } };
    const at = (heading: number) => clearNow(HOME, { placed: [box], layout }, {
      owned, current: HOME, ...occupants({ ...world, toys: {}, order: ['dog-a'], dogs: { 'dog-a': { ...dog, heading } } }, start.packs),
    });
    // Its nose toward the square, then along the room.
    expect(at(Math.PI / 2)).toBe('company');
    expect(at(0)).toBeNull();
    expect(distance(dog.pos, covered)).toBeCloseTo(0.45);
  });
});
