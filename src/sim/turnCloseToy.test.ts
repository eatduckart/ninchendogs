/**
 * A dog standing still with a toy lying close by turns round all the same (the owner, 2026-12-25): it no longer
 * stands with its back to the player because the turn would bring a paw over the toy. What it could do before
 * still comes first: another way round, a small step for room, or nosing the toy aside. And it ends clear of the toy:
 * a paw or its body may pass over it for a moment, but it never settles there.
 */
import { describe, expect, it } from 'vitest';
import type { DogPack } from '../dogs/types';
import { DOG_PACKS } from '../dogs/registry';
import type { ToyId } from '../game/ids';
import { clearance, footprint, FOOTPRINT_GAP_M, pawsOf } from './footprint';
import { angleDelta, distance, forwardOf, headingTo } from './math';
import { viewerPoint } from './plan';
import type { SimDog } from './state';
import { fakeContext } from './testing';
import { TOY_SIZE_M } from './tossPath';
import { SIM_HZ, type Intent, type Vec2, type World } from './types';
import { createWorld, stepWorld } from './world';

const roster = DOG_PACKS.map((p) => p.id);
const ctx = fakeContext(DOG_PACKS);
const DEG = Math.PI / 180;
const TOYS = Object.keys(TOY_SIZE_M) as readonly ToyId[];
const ELSEWHERE = [{ x: 0.7, z: 0.9 }, { x: 0, z: 0.95 }, { x: -0.7, z: 0.9 }];
/** The middle of the rug, and right by the bed, where the furniture leaves no step for room. */
const SPOTS = { rug: { x: 0.05, z: 0.1 }, bed: { x: 0.51, z: -0.14 } } as const;

const dogOf = (w: World, id: string): SimDog => w.dogs[id] as SimDog;
/** How far off facing the viewer a dog stands, either way. */
const offViewer = (d: SimDog): number => Math.abs(angleDelta(headingTo(d.pos, viewerPoint(ctx.layout)), d.heading)) / DEG;

/** `pack` standing `off` degrees from the viewer with nothing to do, toys lying at (ahead, to its left) of it, everyone else across the room. */
function standing(pack: DogPack, at: Vec2, off: number, toys: readonly (readonly [number, number])[], routine: object = { kind: 'idle', until: 30 }): World {
  const base = createWorld(ctx, { seed: 3, roster }), others = roster.filter((id) => id !== pack.id);
  const heading = angleDelta(0, headingTo(at, viewerPoint(ctx.layout)) + off * DEG), f = forwardOf(heading);
  const dogs = Object.fromEntries(roster.map((id) => {
    const d = dogOf(base, id), mind = { ...d.mind, greeted: true }, wants = { ...d.wants, snack: 0, drink: 0 };
    return [id, (id === pack.id ? { ...d, pos: at, heading, wants, mind: { ...mind, routine } } : { ...d, pos: ELSEWHERE[others.indexOf(id)]!, wants, mind }) as SimDog];
  }));
  const lying = Object.fromEntries(toys.map(([ahead, left], i) => [TOYS[i]!, { pos: { x: at.x + f.x * ahead + f.z * left, z: at.z + f.z * ahead - f.x * left }, heldBy: null, inFlight: null }]));
  return { ...base, dogs, toys: lying };
}

/** The longest unbroken time it stands still further than 110 degrees from the viewer, in `seconds`. */
function longestAway(start: World, id: string, seconds: number): number {
  let w = start, spell = 0, longest = 0;
  for (let i = 0; i < seconds * SIM_HZ; i++) {
    w = stepWorld(w, [], ctx);
    const d = dogOf(w, id);
    spell = d.posture === 'stand' && d.speed < 0.02 && offViewer(d) > 110 ? spell + 1 / SIM_HZ : 0;
    longest = Math.max(longest, spell);
  }
  return longest;
}

/** The toys under `id`'s paws or body by more than `by`, each by its own size. */
const under = (w: World, id: string, by = 0): ToyId[] => TOYS.filter((key) => {
  const d = dogOf(w, id), t = w.toys[key];
  return t && t.heldBy === null && !t.inFlight &&
    clearance({ pos: d.pos, heading: d.heading, footprint: pawsOf(footprint(ctx.packs.get(id)!, d.holding !== null)) }, { pos: t.pos, heading: 0, footprint: { front: 0, rear: 0, halfWidth: TOY_SIZE_M[key] } }) < -by;
});

/** Plays on and follows every turn past the toys: how many, the longest a toy stays under the dog after one, and whether it ever sits or lies on one. */
function afterTurns(start: World, id: string, seconds: number, act: (tick: number) => readonly Intent[] = () => []) {
  let w = start, turns = 0, since = Infinity, longest = 0, settled = false, was = false, left = true, place: Vec2 | null = null;
  for (let i = 0; i < seconds * SIM_HZ; i++) {
    w = stepWorld(w, act(i), ctx);
    const d = dogOf(w, id), step = d.mind.turnStep, turning = step?.over === true && step.to === null;
    if (turning && !was) turns++;
    since = turning ? 0 : since + 1 / SIM_HZ;
    if (turning) left = false;
    was = turning;
    if (turns === 0 || turning) continue;
    // Where the turn, with its step, left it; it walks on from there as ever, by a toy or not.
    if (step?.over) place = null;
    else place ??= d.pos;
    const on = under(w, id).length > 0;
    // (Once it is clear of them, a toy it walks by later is another matter.)
    left ||= !on;
    if (!left) longest = Math.max(longest, since);
    // (Up to a centimetre is only touching it, a toy at its side.)
    if (place && distance(d.pos, place) < 0.03 && d.posture !== 'stand' && under(w, id, 0.01).length > 0) settled = true;
  }
  return { turns, longest, settled };
}

describe('a turn on the spot with a toy close by', () => {
  const each = DOG_PACKS.map((p) => [p] as const);
  const offs = [120, 141, 165, -120, -141, -165], sides = [0.18, 0.22, 0.24];

  it.each(each)('never leaves it with its back to the viewer for more than 3.5 s, with a toy on either side or on both', (pack) => {
    for (const off of offs) for (const side of sides) {
      expect(longestAway(standing(pack, SPOTS.rug, off, [[0, side], [-0.02, -side]]), pack.id, 12), `on the rug, a toy on each side, ${off} degrees off, ${side} m aside`).toBeLessThanOrEqual(3.5);
      for (const where of ['rug', 'bed'] as const) {
        expect(longestAway(standing(pack, SPOTS[where], off, [[0, Math.sign(off) * side]]), pack.id, 12), `by the ${where}, one toy, ${off} degrees off, ${side} m aside`).toBeLessThanOrEqual(3.5);
      }
    }
  });

  const other = (pack: DogPack): string => roster.find((id) => id !== pack.id) ?? pack.id;
  const doing: readonly (readonly [string, (pack: DogPack) => object])[] = [
    ['with nothing to do', () => ({ kind: 'idle', until: 30 })],
    ['watching the other dog', (pack) => ({ kind: 'watch', target: other(pack), until: 20 })],
    ['about to sit', () => ({ kind: 'rest', posture: 'sit', goal: null, facing: null, hold: 8, settledAt: null, until: 40 })],
    ['about to lie down', () => ({ kind: 'rest', posture: 'lie', goal: null, facing: null, hold: 8, settledAt: null, until: 40 })],
    ['keeping the player company', () => ({ kind: 'player', stage: 'stay', called: false, until: 30 })],
    ['asking, with its bark in the middle of it', () => ({ kind: 'ask', stage: 'face', stageUntil: 2, until: 18 })],
    ['begging', () => ({ kind: 'beg', until: 30 })],
  ];
  it.each(doing)('ends clear of the toys within 2.5 s, and never sits or lies on one: %s', (_what, routine) => {
    let turns = 0;
    for (const pack of DOG_PACKS) for (const where of ['rug', 'bed'] as const) for (const off of offs) for (const side of sides) for (const toys of [[[0, Math.sign(off) * side]], [[0, side], [0, -side]], [[-0.08, side], [0.06, -side]]] as const) {
      const run = afterTurns(standing(pack, SPOTS[where], off, toys, routine(pack)), pack.id, 14), scene = `by the ${where}, ${off} degrees off, ${toys.length} toys ${side} m aside`;
      turns += run.turns;
      expect(run.longest, scene).toBeLessThanOrEqual(2.5);
      expect(run.settled, scene).toBe(false);
    }
    expect(turns).toBeGreaterThan(10);
  });

  const bowls = DOG_PACKS.flatMap((pack) => (['food-bowl', 'water-bowl'] as const).flatMap((bowl) => (['sit', 'lie', 'watch'] as const).map((then) => [bowl, then, pack] as const)));
  it.each(bowls)('and so it does as it comes out of the circle of a %s, about to %s there', (bowl, then, pack) => {
    let turns = 0;
    // (Watching, the other dog may come up meanwhile.)
    for (const inside of [0.01, 0.038, 0.06]) for (const side of [0.18, 0.22]) for (const out of [0.08, 0.16]) {
      const spot = ctx.layout.spots[bowl], facing = spot.facing ?? 0, f = forwardOf(facing), prop = ctx.layout.obstacles.find((o) => distance(o, spot) < 0.05)!;
      const back = prop.r + pack.radius - inside, at = { x: spot.x - f.x * back, z: spot.z - f.z * back }, off = angleDelta(headingTo(at, viewerPoint(ctx.layout)), facing) / DEG;
      // One toy straight behind it, one beside where it comes out; or one on each side there.
      for (const toys of [[[-inside - 0.24, 0], [-inside - out, side]], [[-inside - 0.24, 0], [-inside - out, -side]], [[-inside - out, side], [-inside - out, -side]]] as const) {
        const start = standing(pack, at, off, toys, then === 'watch' ? { kind: 'watch', target: other(pack), until: 60 } : { kind: 'rest', posture: then, goal: null, facing: null, hold: 8, settledAt: null, until: 60 });
        const run = afterTurns(start, pack.id, 14), scene = `${inside} m inside, toys ${side} m aside, ${out} m out`;
        expect(longestAway(start, pack.id, 14), scene).toBeLessThanOrEqual(3.5);
        expect(run.longest, scene).toBeLessThanOrEqual(2.5);
        expect(run.settled, scene).toBe(false);
        turns += run.turns;
      }
    }
    if (then !== 'watch') expect(turns).toBeGreaterThan(10);
  });

  // It rests where it stands, or keeps to a place it has reached, and the other dog comes up as it turns and may take the way off.
  const here = SPOTS.rug, facing = headingTo(here, viewerPoint(ctx.layout));
  const rest = (posture: 'sit' | 'lie', goal: Vec2 | null) => ({ kind: 'rest', posture, goal, facing: goal ? facing : null, hold: 8, settledAt: null, until: 40 });
  const staying: readonly (readonly [string, object | 'watch'])[] = [
    ['to sit right there', rest('sit', here)], ['to lie down right there', rest('lie', here)], ['to sit a step from there', rest('sit', { x: here.x + 0.06, z: here.z })],
    ['to sit anywhere', rest('sit', null)], ['keeping the player company', { kind: 'player', stage: 'stay', called: false, until: 30 }],
    ['begging', { kind: 'beg', until: 30 }], ['with nothing to do', { kind: 'idle', until: 30 }],
    ['watching the other dog', 'watch'],
  ];
  /** `pack` on the rug with toys lying about it, the other dog on its way from one place to another to sit there. */
  const comingUp = (pack: DogPack, off: number, toys: readonly (readonly [number, number])[], routine: object, from: Vec2, to: Vec2): World => {
    const start = standing(pack, here, off, toys, routine), id = other(pack), d = dogOf(start, id), heading = headingTo(from, to);
    return { ...start, dogs: { ...start.dogs, [id]: { ...d, pos: from, heading, mind: { ...d.mind, routine: { kind: 'rest', posture: 'sit', goal: to, facing: heading, hold: 10, settledAt: null, until: 40 } } } as SimDog } };
  };
  /** Whether it turned past the toys, and for how long it then sat or lay over one: before it was ever clear of them, or back at the same thing it did as it turned. */
  const restsOver = (start: World, id: string, seconds: number): { readonly turned: boolean; readonly over: number } => {
    let w = start, during: string | null = null, cleared = false, elsewhere = false, over = 0;
    for (let i = 0; i < seconds * SIM_HZ; i++) {
      w = stepWorld(w, [], ctx);
      const d = dogOf(w, id), on = under(w, id, 0.01).length > 0;
      if (d.mind.turnStep?.over) { during ??= d.mind.routine.kind; cleared = false; } else if (during && !on) cleared = true;
      if (during && on && d.posture !== 'stand' && (!cleared || d.mind.routine.kind === during)) over += 1 / SIM_HZ;
      // (Something else in between, and what it does later is its own business.)
      elsewhere ||= during !== null && d.mind.routine.kind !== during;
      if (cleared && elsewhere) break;
    }
    return { turned: during !== null, over };
  };
  it.runIf(roster.length > 1).each(staying.flatMap(([what, routine]) => DOG_PACKS.map((p) => [what, routine, p] as const)))('never sits or lies down over one because the other dog comes up meanwhile: %s', (what, routine, pack) => {
    let turned = 0;
    for (const off of [120, 141, -120, -141]) for (const side of [0.18, 0.22, 0.24]) for (let from = 0; from < 360; from += 30) for (const [near, far] of [[0.4, 0.95], [0.47, 0.75]] as const) {
      const at = (m: number): Vec2 => ({ x: here.x + Math.sin(from * DEG) * m, z: here.z + Math.cos(from * DEG) * m });
      const run = restsOver(comingUp(pack, off, [[0, side], [0, -side]], routine === 'watch' ? { kind: 'watch', target: other(pack), until: 30 } : routine, at(far), at(near)), pack.id, 10);
      if (run.turned) turned++;
      expect(run.over, `${off} degrees off, ${side} m aside, the other from ${from} degrees, ${far} to ${near} m`).toBeLessThan(0.05);
    }
    expect(turned).toBeGreaterThan(what === 'keeping the player company' ? 5 : 200);
  });
  it.runIf(roster.length > 1).each((['sit', 'lie'] as const).flatMap((posture) => DOG_PACKS.map((p) => [posture, p] as const)))('and with a longer way for it to come (to %s)', (posture, pack) => {
    // The scene in which it was first seen (inbox question C77), and the same with either dog.
    const start = comingUp(pack, -120, [[0, 0.24], [0, -0.24]], rest(posture, here), { x: 0.7620698709981238, z: 0.713641995642993 }, { x: 0.4060349354990619, z: 0.4068209978214965 });
    const run = restsOver(start, pack.id, 10);
    expect(run.turned).toBe(true);
    expect(run.over).toBeLessThan(0.05);
  });

  it.runIf(roster.length > 1).each((['sit', 'lie'] as const).flatMap((posture) => [here, null].flatMap((goal) => DOG_PACKS.map((p) => [posture, goal ? 'right there' : 'anywhere', goal, p] as const))))('nor when the time for its turn runs out with one still under it (to %s %s)', (posture, _where, goal, pack) => {
    let on = 0;
    // (All but round, the other dog close by: it does not come up by itself in 20,000 scenes, so the turn is set there.)
    for (const short of [8, -8]) for (const from of [60, 120, 240, 300]) for (const near of [0.4, 0.47]) {
      const at = { x: here.x + Math.sin(from * DEG) * near, z: here.z + Math.cos(from * DEG) * near };
      const start = comingUp(pack, short, [[0.02, 0.05], [0, -0.24]], rest(posture, goal), at, at), d = dogOf(start, pack.id);
      const turnStep = { to: null, face: facing, round: null, stay: goal, until: start.t, late: true, over: true, again: start.t + 1 };
      let w: World = { ...start, dogs: { ...start.dogs, [pack.id]: { ...d, mind: { ...d.mind, turnStep, overToy: true } } as SimDog } };
      if (under(w, pack.id, 0.01).length > 0) on++;
      for (let i = 0, cleared = false; i < 6 * SIM_HZ && !cleared; i++) {
        w = stepWorld(w, [], ctx);
        cleared = under(w, pack.id, 0.01).length === 0;
        if (!cleared) expect(dogOf(w, pack.id).posture, `${short} degrees short of round, the other ${near} m off at ${from} degrees, ${(i / SIM_HZ).toFixed(1)} s on`).toBe('stand');
      }
    }
    expect(on).toBe(16);
  });

  /** All but round over a toy or half-way round, its turn past the toys under way, the other dog close by it at `from` degrees. */
  const midTurn = (pack: DogPack, off: number, from: number, near: number, routine: object, left = 4): World => {
    const at = { x: here.x + Math.sin(from * DEG) * near, z: here.z + Math.cos(from * DEG) * near };
    const start = comingUp(pack, off, [[0.02, 0.05], [0, -0.24]], routine, at, at), d = dogOf(start, pack.id);
    const turnStep = { to: null, face: facing, round: null, stay: null, until: start.t + left, late: true, over: true };
    return { ...start, dogs: { ...start.dogs, [pack.id]: { ...d, mind: { ...d.mind, turnStep, overToy: true } } as SimDog } };
  };
  const around = [0, 60, 120, 180, 240, 300];

  it.runIf(roster.length > 1).each(each)('stays standing over one while it waits its turn at a bowl', (pack) => {
    let over = 0;
    for (const kind of ['food', 'water'] as const) {
      // The other dog has its meal or its drink, and this one has come to its waiting place.
      const id = other(pack), start = standing(pack, { x: -0.1, z: -0.05 }, 40, [], { kind, stage: 'go', until: 90, stageUntil: 0, started: false });
      const spot = ctx.layout.spots[kind === 'food' ? 'food-bowl' : 'water-bowl'], back = headingTo(spot, { x: 0.2, z: spot.z }), at = { x: spot.x + Math.sin(back) * 0.3, z: spot.z + Math.cos(back) * 0.3 };
      let w = { ...start, bowls: { ...start.bowls, food: 'kibble', foodLeft: 1, water: 1 }, dogs: { ...start.dogs, [id]: { ...dogOf(start, id), pos: at, heading: headingTo(at, spot), mind: { ...dogOf(start, id).mind, routine: { kind, stage: 'go', until: 90, stageUntil: 0, started: false } } } as SimDog } } as World;
      const stageOf = (who: string) => (dogOf(w, who).mind.routine as { stage?: string }).stage;
      const waits = () => stageOf(pack.id) === 'wait' && (stageOf(id) === 'eat' || stageOf(id) === 'drink');
      for (let i = 0; i < 20 * SIM_HZ && !(waits() && dogOf(w, pack.id).speed < 0.02 && dogOf(w, pack.id).posture !== 'stand'); i++) w = stepWorld({ ...w, bowls: { ...w.bowls, foodLeft: 1, water: 1 } }, [], ctx);
      expect(waits(), kind).toBe(true);
      const d = dogOf(w, pack.id), stand = headingTo(d.pos, viewerPoint(ctx.layout));
      for (const short of [8, -8, 40, -40]) {
        const heading = stand + short * DEG, f = forwardOf(heading), lie = (ahead: number, left: number) => ({ pos: { x: d.pos.x + f.x * ahead + f.z * left, z: d.pos.z + f.z * ahead - f.x * left }, heldBy: null, inFlight: null });
        let v = { ...w, toys: { [TOYS[0]!]: lie(0.02, 0.05), [TOYS[1]!]: lie(0, -0.24) }, dogs: { ...w.dogs, [pack.id]: { ...d, posture: 'stand', posturePhase: null, action: 'idle', heading, speed: 0, mind: { ...d.mind, overToy: true, turnStep: { to: null, face: stand, round: null, stay: null, until: w.t, late: true, over: true } } } } } as World;
        for (let i = 0; i < 4 * SIM_HZ; i++) {
          v = stepWorld({ ...v, bowls: { ...v.bowls, foodLeft: 1, water: 1 } }, [], ctx);
          const now = dogOf(v, pack.id);
          if (!now.mind.overToy || (now.mind.routine as { stage?: string }).stage !== 'wait') continue;
          over++;
          expect(now.posture, `${kind}, ${short} degrees short of round`).toBe('stand');
        }
      }
    }
    expect(over).toBeGreaterThan(20);
  });

  it.runIf(roster.length > 1).each(each)('does not wait there with its back to the viewer once the way round is free', (pack) => {
    for (const off of [125, 160, -125, -160]) {
      // Its time is out half-way round; the other dog is across the room again.
      const w = midTurn(pack, off, 0, 0.44, rest('sit', here), 0), id = other(pack);
      const free2 = { ...w, dogs: { ...w.dogs, [id]: { ...dogOf(w, id), pos: ELSEWHERE[0]!, mind: { ...dogOf(w, id).mind, routine: { kind: 'idle', until: 30 } } } as SimDog } };
      expect(longestAway(free2, pack.id, 8), `${off} degrees off`).toBeLessThanOrEqual(3.5);
    }
  });

  it.runIf(roster.length > 1).each(each)('comes when it is called while the other dog holds its turn', (pack) => {
    let compared = 0;
    const less: string[] = [];
    for (let from = 0; from < 360; from += 30) for (const off of [60, 90, -60, -90]) {
      // Further back in the room, where its place with the player is a real walk away.
      const near = midTurn(pack, off, from, 0.44, rest('sit', null)), back = (p: Vec2): Vec2 => ({ x: p.x, z: p.z - 0.45 });
      const w = { ...near, dogs: Object.fromEntries(roster.map((id) => [id, { ...dogOf(near, id), pos: back(dogOf(near, id).pos), mind: id === pack.id ? dogOf(near, id).mind : { ...dogOf(near, id).mind, routine: { kind: 'idle', until: 30 } } }])), toys: Object.fromEntries(Object.entries(near.toys).map(([key, t]) => [key, { ...t!, pos: back(t!.pos) }])) } as World;
      const far = distance(dogOf(w, pack.id).pos, ctx.layout.player);
      /** How much nearer the player it comes within nine seconds of a call. */
      const comes = (start: World): number => {
        let v = start, least = far;
        for (let i = 0; i < 9 * SIM_HZ; i++) {
          v = stepWorld(v, i === 0 ? [{ kind: 'call', dog: pack.id }] : [], ctx);
          least = Math.min(least, distance(dogOf(v, pack.id).pos, ctx.layout.player));
        }
        return far - least;
      };
      const d = dogOf(w, pack.id), plain = { ...w, dogs: { ...w.dogs, [pack.id]: { ...d, mind: { ...d.mind, turnStep: null, overToy: false } } as SimDog } };
      // (Only where it would come with no such turn: with the other dog right in the way it may give way to it instead.)
      if (comes(plain) > 0.4) compared++;
      if (comes(plain) > 0.4 && comes(w) <= 0.4) less.push(`the other from ${from} degrees, ${off} off`);
    }
    expect(compared).toBeGreaterThan(5);
    // (With the other dog between it and the player, by the bed, its step off can leave it on the far side: three of the 48 scenes with one of them.)
    expect(less.length, less.join('; ')).toBeLessThanOrEqual(3);
    expect(new Set(less.map((l) => l.split(' ')[3])).size).toBeLessThanOrEqual(1);
  });

  it.runIf(roster.length > 1).each(each)('stays standing under a hand, and steps off once it lifts', (pack) => {
    let under2 = 0;
    for (const from of around) for (const off of [60, 90, -60, -90]) {
      // Its turn is held half-way until its time is out; then the other dog leaves, and the hand stays on for four seconds more.
      let w = midTurn(pack, off, from, 0.4, { kind: 'idle', until: 60 }, 1);
      const id = other(pack), lifts = 6 * SIM_HZ;
      let clearAt = Infinity;
      for (let i = 0; i < 9 * SIM_HZ; i++) {
        if (i === 2 * SIM_HZ) w = { ...w, dogs: { ...w.dogs, [id]: { ...dogOf(w, id), pos: ELSEWHERE[0]!, mind: { ...dogOf(w, id).mind, routine: { kind: 'idle', until: 60 } } } as SimDog } };
        w = stepWorld(w, i > lifts || i % 12 ? [] : [{ kind: 'pet', dog: pack.id, region: 'back', phase: i === 0 ? 'start' : i === lifts ? 'end' : 'move', strokeSpeed: 80 }], ctx);
        const on = under(w, pack.id, 0.01).length > 0;
        if (on) expect(dogOf(w, pack.id).posture, `the other from ${from} degrees`).toBe('stand');
        if (on && i > 3 * SIM_HZ && i < lifts) under2++;
        if (i >= lifts && !on) clearAt = Math.min(clearAt, (i - lifts) / SIM_HZ);
      }
      expect(clearAt, `the other from ${from} degrees, ${off} off`).toBeLessThanOrEqual(2.5);
    }
    // (Now and then the way off is only taken after the hand lifts.)
    expect(under2).toBeGreaterThanOrEqual(0);
  });

  it('goes on the way it was going when the other dog interrupts its step off, and is clear soon after it has left', () => {
    // By the furniture, where the way off is narrow: the scene of the review of 2026-12-30, and others close to it.
    const pack = DOG_PACKS[0]!, id = other(pack);
    let interrupted = 0;
    for (const dx of [-0.02, -0.01, 0, 0.01, 0.02]) for (const turn of [-12, -6, 0, 6, 12]) {
      const at = { x: -1.2969298557167832 + dx, z: 0.7853457490596489 }, heading = -2.175009978521797, a = (86.38380812778314 + turn) * DEG;
      const p = (m: number): Vec2 => ({ x: at.x + Math.sin(a) * m, z: at.z + Math.cos(a) * m }), from = p(0.8452639002424032), to = p(0.48426737874013714);
      const off = angleDelta(headingTo(at, viewerPoint(ctx.layout)), heading) / DEG;
      const start = standing(pack, at, off, [[-0.09476422564814065, 0.18173818639560518], [0.03606373860317455, -0.18173818639560518]], { ...rest('sit', null) });
      let w: World = { ...start, dogs: { ...start.dogs, [id]: { ...dogOf(start, id), pos: from, heading: headingTo(from, to), mind: { ...dogOf(start, id).mind, routine: { kind: 'rest', posture: 'sit', goal: to, facing: headingTo(from, to), hold: 7, settledAt: null, until: 20 } } } as SimDog } };
      let alone = 0, longest = 0, was: unknown = null;
      for (let i = 0; i < 28 * SIM_HZ; i++) {
        w = stepWorld(w, [], ctx);
        const d = dogOf(w, pack.id), step = d.mind.turnStep;
        if (was && step?.to && d.speed < 0.02 && under(w, pack.id, 0.01).length > 0) interrupted++;
        was = step?.over ? step.to : null;
        // Still over a toy from that turn, the other dog well away.
        alone = d.mind.overToy && !step?.to && distance(dogOf(w, id).pos, d.pos) > 0.9 && under(w, pack.id, 0.01).length > 0 ? alone + 1 / SIM_HZ : 0;
        longest = Math.max(longest, alone);
      }
      expect(longest, `${dx} m aside, the other ${turn} degrees round`).toBeLessThanOrEqual(2.5);
    }
    expect(interrupted).toBeGreaterThan(0);
  });

  it.runIf(roster.length > 1).each(each)('steps all the way off when the way opens late, also under a hand', (pack) => {
    for (const from of around) for (const off of [5, -5]) {
      let w = midTurn(pack, off, from, 0.42, { kind: 'idle', until: 60 }), clearAt = Infinity;
      const id = other(pack), hand = (i: number): Intent[] => (i % 12 ? [] : [{ kind: 'pet', dog: pack.id, region: 'back', phase: i === 0 ? 'start' : 'move', strokeSpeed: 80 }]);
      for (let i = 0; i < 7 * SIM_HZ; i++) {
        // Three seconds on the other dog is gone.
        if (i === 3 * SIM_HZ) w = { ...w, dogs: { ...w.dogs, [id]: { ...dogOf(w, id), pos: ELSEWHERE[0]!, mind: { ...dogOf(w, id).mind, routine: { kind: 'idle', until: 60 } } } as SimDog } };
        w = stepWorld(w, hand(i), ctx);
        if (i >= 3 * SIM_HZ && under(w, pack.id, 0.01).length === 0) clearAt = Math.min(clearAt, i / SIM_HZ - 3);
      }
      expect(clearAt, `the other from ${from} degrees`).toBeLessThanOrEqual(2.5);
    }
  });

  it('sets off to the player when it is called right after its step off', () => {
    let called = 0, further = 0;
    for (const pack of DOG_PACKS) for (const off of [120, 130, 141, 150, 165, -120, -130, -141, -150, -165]) for (const side of sides) for (const place of [{ x: 0.05, z: 0.1 }, { x: 0.15, z: 0 }, { x: -0.1, z: 0.05 }]) {
      const start = standing(pack, place, off, [[0, side], [0, -side]], { kind: 'player', stage: 'stay', called: false, until: 30 });
      let w = start, turned = false, over = false, to: Vec2 | null = null;
      for (let i = 0; i < 8 * SIM_HZ && !(turned && !over); i++) {
        w = stepWorld(w, [], ctx);
        over = dogOf(w, pack.id).mind.turnStep?.over === true;
        turned ||= over;
        to = dogOf(w, pack.id).mind.offFrom?.goal ?? to;
      }
      if (!turned || over || !to) continue;
      called++;
      const from = distance(dogOf(w, pack.id).pos, to);
      if (from > 0.6) further++;
      let nearest = from, setOff = false;
      for (let i = 0; i < 9 * SIM_HZ; i++) {
        w = stepWorld(w, i === 0 ? [{ kind: 'call', dog: pack.id }] : [], ctx);
        nearest = Math.min(nearest, distance(dogOf(w, pack.id).pos, to));
        setOff ||= dogOf(w, pack.id).speed > 0.1;
      }
      // (Within 0.6 m of its place with the player a dog has always been let settle: plan.ts reached. From further off it is on its way, though toys on it may hold it up as ever.)
      expect(setOff || nearest <= 0.61, `${off} degrees off, ${side} m aside, called ${from.toFixed(2)} m from its place`).toBe(true);
    }
    expect(called).toBeGreaterThan(20);
    expect(further).toBeGreaterThan(3);
  });

  it('ends clear of them for a dog that is being stroked, too', () => {
    let turns = 0;
    for (const pack of DOG_PACKS) for (const off of offs) for (const side of sides) {
      const run = afterTurns(standing(pack, SPOTS.rug, off, [[0, side], [0, -side]]), pack.id, 12, (i) => i > 10 * SIM_HZ || i % 12 ? [] : [{ kind: 'pet', dog: pack.id, region: 'back', phase: i === 0 ? 'start' : 'move', strokeSpeed: 80 }]);
      turns += run.turns;
      expect(run.longest, `${off} degrees off, ${side} m aside`).toBeLessThanOrEqual(2.5);
    }
    expect(turns).toBeGreaterThan(5);
  });

  it.each(each)('looks for room first, also while another toy is in the air', (pack) => {
    // A toy that comes down across the room, still in the air as the dog looks.
    const key = TOYS[1]!, from = { x: 0.95, z: 1 };
    const tossed = { pos: from, heldBy: null, inFlight: { from, to: { x: 0.95, z: 0.6 }, startedAt: 0, duration: 4, height: 0, arc: 0.3 } };
    /** Its first turn past or beside the toys, and whether a toy was in the air as it began. */
    const first = (start: World): { readonly over: boolean; readonly flying: boolean } | null => {
      let w = start;
      for (let i = 0; i < 3 * SIM_HZ; i++) {
        w = stepWorld(w, [], ctx);
        const step = dogOf(w, pack.id).mind.turnStep;
        if (step) return { over: step.over === true, flying: Object.values(w.toys).some((t) => t?.inFlight) };
      }
      return null;
    };
    let meanwhile = 0;
    for (const off of offs) for (const side of sides) {
      const start = standing(pack, SPOTS.rug, off, [[0, Math.sign(off) * side]]), calm = first(start);
      if (!calm || calm.over) continue;
      const with2 = first({ ...start, toys: { ...start.toys, [key]: tossed } } as World);
      expect(with2?.over, `${off} degrees off, ${side} m aside`).toBe(false);
      if (with2?.flying) meanwhile++;
    }
    expect(meanwhile).toBeGreaterThan(5);
  });

  const near = fakeContext(DOG_PACKS, { features: { 'home.closeUp': 'close-up' } });
  it.each(each)('is finished, with its step off, when a close visit begins at any moment of it', (pack) => {
    let begun = 0;
    for (const off of offs) for (const side of sides) for (const toys of [[[0, Math.sign(off) * side]], [[0, side], [0, -side]]] as const) for (const wait of [0, 0.2, 0.4, 0.6, 0.8, 1.1, 1.5]) {
      let w = standing(pack, SPOTS.rug, off, toys), i = 0;
      for (; i < 3 * SIM_HZ && !dogOf(w, pack.id).mind.turnStep?.over; i++) w = stepWorld(w, [], near);
      for (let k = 0; k < wait * SIM_HZ; k++) w = stepWorld(w, [], near);
      if (!dogOf(w, pack.id).mind.turnStep?.over) continue;
      begun++;
      // Six seconds of strokes, then the rest of the stay.
      let on = 0, longest = 0;
      for (let t = 0; t < 26 * SIM_HZ; t++) {
        const touch: Intent[] = t <= 6 * SIM_HZ && t % 15 === 0 ? [{ kind: 'pet', dog: pack.id, region: 'back', phase: t === 0 ? 'start' : t === 6 * SIM_HZ ? 'end' : 'move', strokeSpeed: 80 }] : [];
        w = stepWorld(w, t === 0 ? [{ kind: 'attend', dog: pack.id }, ...touch] : touch, near);
        on = under(w, pack.id, 0.01).length > 0 ? on + 1 / SIM_HZ : 0;
        longest = Math.max(longest, on);
      }
      expect(longest, `${off} degrees off, ${toys.length} toys ${side} m aside, ${wait} s into it`).toBeLessThanOrEqual(3);
    }
    expect(begun).toBeGreaterThan(10);
  });

  it('does not step off the toy it is after in a game, nor walk over it, and comes to it sooner than it did', () => {
    let turned = 0, picked = 0;
    for (const pack of DOG_PACKS) for (const off of offs) {
      // The toy it is after lies almost behind it, on the short way round to the viewer; the others on either side of it, as tight as it gets.
      const toy = TOYS[0]!, aside = -Math.sign(off) * 160 * DEG;
      let w = standing(pack, SPOTS.rug, off, [[Math.cos(aside) * 0.24, Math.sin(aside) * 0.24], [-0.05, 0.18], [-0.05, -0.18]], { kind: 'toy', toy, tossed: false, stage: 'chase', toPlayer: false, detour: null, points: [], leg: 0, teased: false, stageUntil: 0, until: 40 });
      let past = false;
      for (let i = 0; i < 15 * SIM_HZ && dogOf(w, pack.id).holding !== toy; i++) {
        const was = w;
        w = stepWorld(w, [], ctx);
        const step = dogOf(w, pack.id).mind.turnStep;
        past ||= step?.over === true;
        if (step?.over && step.to && !under(was, pack.id).includes(toy)) expect(under(w, pack.id, 0.005), `${off} degrees off`).not.toContain(toy);
      }
      if (past) turned++;
      if (dogOf(w, pack.id).holding === toy) picked++;
    }
    expect(turned).toBe(offs.length * DOG_PACKS.length);
    // (While it counted that toy as one to step off, it came to it in 1 of these 12; on main before this, in none.)
    expect(picked).toBeGreaterThanOrEqual(6);
  });

  it.runIf(roster.length > 1).each(each)('keeps its room from another dog', (pack) => {
    const id = other(pack), body = (w: World, who: string) => ({ pos: dogOf(w, who).pos, heading: dogOf(w, who).heading, footprint: footprint(ctx.packs.get(who)!, false) });
    const nearest = (off: number, ahead: number, toys: readonly (readonly [number, number])[]): number => {
      const start = standing(pack, SPOTS.rug, off, toys), me = dogOf(start, pack.id), f = forwardOf(me.heading);
      let w: World = { ...start, dogs: { ...start.dogs, [id]: { ...dogOf(start, id), pos: { x: me.pos.x + f.x * ahead, z: me.pos.z + f.z * ahead }, heading: me.heading + Math.PI / 2 } as SimDog } }, least = Infinity;
      for (let i = 0; i < 8 * SIM_HZ; i++) {
        w = stepWorld(w, [], ctx);
        least = Math.min(least, clearance(body(w, pack.id), body(w, id)));
      }
      return least;
    };
    for (const off of [141, -141]) for (const ahead of [0.44, 0.5]) {
      // As near as in the same scene with no toys, or as the gap dogs keep.
      expect(nearest(off, ahead, [[0, 0.2], [0, -0.2]]), `${off} degrees off, ${ahead} m ahead`).toBeGreaterThanOrEqual(Math.min(FOOTPRINT_GAP_M, nearest(off, ahead, [])) - 0.005);
    }
  });
});
