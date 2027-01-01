import { describe, expect, it } from 'vitest';
import { DOG_PACKS } from '../dogs/registry';
import { clearance, FOOTPRINT_GAP_M, HEAD_DOWN, headSpace, wholeBody } from './footprint';
import { angleDelta, headingTo } from './math';
import { startFood, startLook, startToy, startWater, viewerPoint } from './plan';
import type { Routine, SimDog } from './state';
import { fakeContext } from './testing';
import { SIM_HZ, type DogState, type Intent, type World } from './types';
import { endVisit } from './routines';
import { createWorld, stepWorld } from './world';

/**
 * Coming closer to a dog (G20, home.closeUp) in the full home. What it was already on its way to comes
 * first: its meal, its water, the toy just thrown. And the two dogs keep room for their whole bodies.
 */
const roster = DOG_PACKS.map((p) => p.id);
const home = (view: 'room' | 'close-up') => fakeContext(DOG_PACKS, { features: { 'home.closeUp': view, 'play.dragToss': 'drag' } });
const ctx = home('close-up');
const hello = (w: World): Intent[] => w.order.map((dog) => ({ kind: 'call', dog }));
const mindOf = (w: World, id: string) => (w.dogs[id] as SimDog).mind;

/** When the bowl is filled or the toy thrown. */
const SERVE = 15 * SIM_HZ;

/** A tap, then a slow stroke for two seconds, from `at` on. */
function visit(dog: string, t: number, region: 'back' | 'paws' = 'back'): Intent[] {
  if (t < 0 || t > 2 * SIM_HZ) return [];
  const stroke: Intent = { kind: 'pet', dog, region, strokeSpeed: 120, phase: t === 0 ? 'start' : t === 2 * SIM_HZ ? 'end' : 'move' };
  return t === 0 ? [{ kind: 'tap-dog', dog }, { kind: 'attend', dog }, stroke] : [stroke];
}

/** Plays until `dog` is on its way (20 steps in), visits it, and says how long until `done`, or null. */
function onTheWay(ctx: ReturnType<typeof home>, seed: number, dog: string, serve: Intent, going: (w: World) => boolean, done: (w: World) => boolean): { secs: number | null } | null {
  let w = createWorld(ctx, { seed, roster });
  let from = -1, since = 0;
  for (let i = 0; i < SERVE + 75 * SIM_HZ; i++) {
    // It would like a drink: a full bowl draws only a dog who does.
    if (i === SERVE && serve.kind === 'serve-water') w = { ...w, dogs: { ...w.dogs, [dog]: { ...w.dogs[dog]!, wants: { ...w.dogs[dog]!.wants, drink: 0.5 } } } };
    const inputs = i === 0 ? hello(w) : i === SERVE ? [serve] : [];
    w = stepWorld(w, from < 0 ? inputs : [...inputs, ...visit(dog, i - from)], ctx);
    if (i > SERVE && from < 0) {
      since = going(w) ? since + 1 : 0;
      if (since === 20) from = i + 1;
      else if (i > SERVE + 15 * SIM_HZ) return null;
    } else if (from >= 0 && done(w)) return { secs: (i - from) / SIM_HZ };
  }
  return { secs: null };
}

describe('coming closer to a dog with something already on its mind', () => {
  it.each(roster.map((_, i) => i))('lets dog %i finish the way to its meal, its water or the toy just thrown', (index) => {
    const dog = roster[index]!;
    const cases: [string, Intent, (w: World) => boolean, (w: World) => boolean][] = [
      ['meal', { kind: 'serve-food', food: 'kibble' }, (w) => { const r = mindOf(w, dog).routine; return r.kind === 'food' && r.stage === 'go'; }, (w) => w.dogs[dog]!.action === 'eat'],
      ['water', { kind: 'serve-water' }, (w) => { const r = mindOf(w, dog).routine; return r.kind === 'water' && r.stage === 'go'; }, (w) => w.events.some((e) => e.kind === 'drink' && e.dog === dog)],
      ['throw', { kind: 'toss-toy', toy: 'ball', to: { x: 0.3, z: -0.3 } }, (w) => { const r = mindOf(w, dog).routine; return r.kind === 'toy' && !!r.tossed && r.stage === 'chase' && !w.toys[r.toy]?.inFlight; },
        (w) => w.events.some((e) => e.kind === 'pickup' && e.dog === dog)],
    ];
    for (const [name, serve, going, done] of cases) {
      let met = 0;
      for (let seed = 1; seed <= 30; seed++) {
        const result = onTheWay(ctx, seed, dog, serve, going, done);
        if (!result) continue;
        met++;
        // The very same strokes in the room view (where one may be held up on the way, too).
        const inRoom = onTheWay(home('room'), seed, dog, serve, going, done)!;
        if (inRoom.secs === null) continue;
        expect(result.secs, `${name}, seed ${seed}`).not.toBeNull();
        expect(result.secs, `${name}, seed ${seed}`).toBeLessThan(20);
      }
      expect(met, `${name}: met on the way`).toBeGreaterThan(0);
    }
  }, 60_000);

  it.each([['chase', 'back'], ['pickup', 'back'], ['carry', 'back'], ['carry', 'paws']] as const)('counts a throw as play, once, as in the room, when the visit begins in its %s with a hand at the %s', (stage, region) => {
    let fetched = 0, letBe = 0;
    for (const dog of roster) for (let seed = 1; seed <= 30; seed++) {
      const counted = (['room', 'close-up'] as const).map((view) => {
        const on = fakeContext(DOG_PACKS, { features: { 'home.closeUp': view, 'play.dragToss': 'drag', 'economy.wallet': 'on' } });
        let w = createWorld(on, { seed, roster }), from = -1, plays = 0, wallet = 0, picked = stage === 'carry';
        for (let i = 0; i < 60 * SIM_HZ && (from < 0 || i - from <= 20 * SIM_HZ); i++) {
          const inputs: Intent[] = i === 0 ? hello(w) : i === SERVE ? [{ kind: 'toss-toy', toy: 'ball', to: { x: 0.3, z: -0.3 } }] : [];
          const r = mindOf(w, dog).routine;
          if (from < 0 && i > SERVE && r.kind === 'toy' && r.tossed && r.stage === stage && !w.toys[r.toy]?.inFlight) from = i;
          // Only the touch: in the room a long stroke can hold the dog up on its way.
          w = stepWorld(w, from < 0 ? inputs : [...inputs, ...visit(dog, i - from, region).filter((v) => view === 'close-up' || v.kind !== 'pet')], on);
          if (from < 0) continue;
          picked ||= w.events.some((e) => e.kind === 'pickup' && e.dog === dog);
          plays += w.events.filter((e) => e.kind === 'care' && e.dog === dog && e.what === 'play').length;
          wallet += w.playerCareKinds?.filter((k) => k.dog === dog && k.what === 'play').length ?? 0;
        }
        return from < 0 ? null : { plays, wallet, picked };
      });
      // (A game the dog began by itself meanwhile would count as its own.)
      if (counted[0]?.wallet !== 1) continue;
      // (With the other dog right by the toy it may let it be, as in the room. Then there is nothing to count.)
      if (!counted[1]!.picked) {
        letBe++;
        continue;
      }
      fetched++;
      expect(counted[1]?.wallet, `seed ${seed}`).toBe(1);
      expect(counted[1]!.plays, `seed ${seed}`).toBeGreaterThan(0);
    }
    expect(fetched).toBeGreaterThan(5);
    expect(letBe).toBeLessThanOrEqual(1);
  }, 120_000);

  /** Both dogs called over, a throw after fifteen seconds to a place that changes with the seed, until a dog has the toy. */
  function fetchedBy(seed: number, view: 'room' | 'close-up', stop: (w: World, dog: string) => boolean = (w, dog) => w.dogs[dog]!.holding === 'ball', room: 'usual' | 'wider' = 'usual'): { w: World; dog: string; on: ReturnType<typeof fakeContext> } | null {
    const on = fakeContext(DOG_PACKS, { features: { 'home.closeUp': view, 'play.dragToss': 'drag', 'economy.wallet': 'on', 'home.room': room === 'wider' ? 'wider' : 'today' } });
    const part = (a: number, b: number): number => { const v = Math.sin(a) * b; return v - Math.floor(v); };
    const to = { x: -0.9 + 1.8 * part(seed * 12.9898, 43758.5453), z: -0.8 + 1.4 * part(seed * 78.233, 12345.678) };
    let w = createWorld(on, { seed, roster });
    for (let i = 0; i < 45 * SIM_HZ; i++) {
      w = stepWorld(w, i === 0 ? hello(w) : i === SERVE ? [{ kind: 'toss-toy', toy: 'ball', to }] : [], on);
      const dog = i > SERVE ? roster.find((id) => { const r = mindOf(w, id).routine; return r.kind === 'toy' && r.toy === 'ball' && r.tossed && stop(w, id); }) : undefined;
      if (dog) return { w, dog, on };
    }
    return null;
  }
  /** Plays on for `secs`, and how often the dog's play counted: as a moment, and as the player's own. */
  function countOn(start: World, dog: string, on: ReturnType<typeof fakeContext>, first: readonly Intent[], secs = 25) {
    let w = start, moments = 0, players = 0, drops = 0;
    for (let i = 0; i < secs * SIM_HZ && drops < 1; i++) {
      w = stepWorld(w, i === 0 ? first : [], on);
      moments += w.events.filter((e) => e.kind === 'care' && e.dog === dog && e.what === 'play').length;
      players += w.playerCareKinds?.filter((k) => k.dog === dog && k.what === 'play').length ?? 0;
      drops += w.events.filter((e) => e.kind === 'drop' && e.dog === dog).length;
    }
    // A moment more: nothing counts a second time.
    for (let i = 0; i < 2 * SIM_HZ; i++) {
      w = stepWorld(w, [], on);
      players += w.playerCareKinds?.filter((k) => k.dog === dog && k.what === 'play').length ?? 0;
    }
    return { w, moments, players, drops };
  }
  const near = (dog: string): Intent[] => [{ kind: 'tap-dog', dog }, { kind: 'attend', dog }];
  const withMind = (w: World, dog: string, change: Partial<SimDog['mind']>): World => {
    const d = w.dogs[dog] as SimDog;
    return { ...w, dogs: { ...w.dogs, [dog]: { ...d, mind: { ...d.mind, ...change } } as SimDog } };
  };

  const doing: [string, (now: number, other: string) => Routine][] = [
    ['attend', (now) => ({ kind: 'attend', until: now + 20 })],
    ['attend, its stay just over', (now) => ({ kind: 'attend', until: now })],
    ['space', (now) => ({ kind: 'space', goal: { x: 0, z: 0.1 }, until: now + 6 })],
    ['space, turned to the player', (now) => ({ kind: 'space', goal: { x: 0, z: 0.1 }, until: now + 6, facing: 0 })],
    ['idle', (now) => ({ kind: 'idle', until: now + 6 })],
    ['look', (now) => startLook(now, 'player', 6)],
    ['rest', (now) => ({ kind: 'rest', posture: 'sit', goal: null, facing: null, hold: 4, settledAt: null, until: now + 8 })],
    ['wander', (now) => ({ kind: 'wander', goal: { x: 0.4, z: 0.2 }, then: 'look', until: now + 8 })],
    ['food', (now) => startFood(now)],
    ['water', (now) => startWater(now)],
    ['player', (now) => ({ kind: 'player', stage: 'stay', called: false, stageUntil: now + 4, until: now + 6 })],
    ['watch', (now, other) => ({ kind: 'watch', target: other, until: now + 6 })],
    ['ask', (now) => ({ kind: 'ask', stage: 'wait', stageUntil: now + 4, until: now + 6 })],
    ['beg', (now) => ({ kind: 'beg', until: now + 6 })],
    ['another toy', (now) => startToy(now, 'rope', false, null, 'self')],
  ];
  it.each(doing)('counts a fetched throw once as the toy is set down, whatever the dog does by then: %s', (_, routine) => {
    let met = 0;
    for (let seed = 21; seed <= 32; seed++) {
      const start = fetchedBy(seed, 'close-up');
      if (!start) continue;
      const { dog, on } = start, other = roster.find((id) => id !== dog)!;
      const w = withMind(stepWorld(start.w, near(dog), on), dog, { routine: routine(start.w.t, other) });
      for (const then of [w, endVisit(w)]) {
        const { w: after, ...count } = countOn(then, dog, on, []);
        expect(count, `seed ${seed}`).toEqual({ moments: 1, players: 1, drops: 1 });
        expect(mindOf(after, dog).metGame).toBeUndefined();
      }
      met++;
    }
    expect(met).toBeGreaterThan(5);
  }, 60_000);

  it.each([123, 437, 1084, 1117, 1193, 1195, 1201])('counts it through a step for room with the toy in its mouth (seed %i)', (seed) => {
    const start = fetchedBy(seed, 'close-up')!;
    const { dog, on } = start;
    expect(countOn(start.w, dog, on, near(dog))).toMatchObject({ moments: 1, players: 1, drops: 1 });
    // The view moves on to the other dog with the toy still held.
    expect(countOn(endVisit(stepWorld(start.w, near(dog), on)), dog, on, near(roster.find((id) => id !== dog)!))).toMatchObject({ moments: 1, players: 1, drops: 1 });
  });

  it.each([['moves over to the other dog', 460], ['moves over to the other dog', 469], ['moves over to the other dog', 746], ['goes back, and the dog is called over with the toy in its mouth', 21]] as const)(
    'counts a throw taken up only after the view %s (seed %i)', (how, seed) => {
      for (const room of ['usual', 'wider'] as const) {
        const start = fetchedBy(seed, 'close-up', (w, id) => { const r = mindOf(w, id).routine; return r.kind === 'toy' && r.stage === 'pickup'; }, room);
        if (!start) continue;
        const { dog, on } = start, other = roster.find((id) => id !== dog)!;
        let w = stepWorld(start.w, near(dog), on), players = 0;
        for (let i = 1; i < 35 * SIM_HZ; i++) {
          if (i === 5) w = endVisit(w);
          const holds = w.dogs[dog]!.holding === 'ball';
          const inputs: Intent[] = i === 5 && how.startsWith('moves') ? near(other) : i === 120 && !how.startsWith('moves') && holds ? [{ kind: 'call', dog }] : [];
          w = stepWorld(w, inputs, on);
          players += w.playerCareKinds?.filter((k) => k.dog === dog && k.what === 'play').length ?? 0;
        }
        expect(players, room).toBe(1);
      }
    }, 60_000);

  it('a toy the dog took up by itself is its own game, on a visit too', () => {
    let met = 0;
    for (const dog of roster) for (let seed = 1; seed <= 12; seed++) {
      let w = createWorld(ctx, { seed, roster });
      const on = fakeContext(DOG_PACKS, { features: { ...ctx.features, 'economy.wallet': 'on' } });
      for (let i = 0; i < SERVE; i++) w = stepWorld(w, i === 0 ? hello(w) : [], on);
      if (w.dogs[dog]!.holding !== null) continue;
      w = withMind(w, dog, { routine: startToy(w.t, 'rope', false, null, 'self') });
      for (let i = 0; i < 15 * SIM_HZ && w.dogs[dog]!.holding === null; i++) w = stepWorld(w, [], on);
      if (w.dogs[dog]!.holding === null) continue;
      met++;
      expect(countOn(w, dog, on, near(dog)), `seed ${seed}`).toMatchObject({ moments: 1, players: 0, drops: 1 });
    }
    expect(met).toBeGreaterThan(5);
  }, 60_000);

  it('a pickup after the stay has run out is one as in the room, and still counts once', () => {
    let met = 0;
    for (let seed = 21; seed <= 32; seed++) {
      const start = fetchedBy(seed, 'close-up', (w, id) => { const r = mindOf(w, id).routine; return r.kind === 'toy' && r.stage === 'pickup'; });
      if (!start) continue;
      const { dog, on } = start;
      let w = stepWorld(start.w, near(dog), on);
      w = withMind(w, dog, { closeUntil: w.t });
      for (let i = 0; i < 5 * SIM_HZ && w.dogs[dog]!.holding === null; i++) w = stepWorld(w, [], on);
      if (w.dogs[dog]!.holding === null) continue;
      met++;
      const { routine } = mindOf(w, dog);
      expect(routine.kind, `seed ${seed}`).toBe('toy');
      expect(routine, `seed ${seed}`).not.toHaveProperty('attend');
      expect(countOn(w, dog, on, [], 40), `seed ${seed}`).toMatchObject({ players: 1, drops: 1 });
    }
    expect(met).toBeGreaterThan(5);
  }, 60_000);

  it('a dog still on its way to the toy stops under a hand in the room, once the visit is over', () => {
    const start = fetchedBy(21, 'close-up', (w, id) => { const r = mindOf(w, id).routine; return r.kind === 'toy' && r.stage === 'chase' && !w.toys.ball?.inFlight; })!;
    const w = stepWorld(start.w, near(start.dog), start.on);
    expect(mindOf(w, start.dog).routine).toMatchObject({ kind: 'toy', attend: true });
    expect(mindOf(endVisit(w), start.dog).routine).not.toHaveProperty('attend');
  });

  it('the mark of a game ends with the errand when the toy is not taken up', () => {
    const onItsWay = (w: World, id: string) => { const r = mindOf(w, id).routine; return r.kind === 'toy' && r.stage === 'chase' && !w.toys.ball?.inFlight; };
    const start = fetchedBy(21, 'close-up', onItsWay)!, { dog, on } = start, other = roster.find((id) => id !== dog)!;
    const met = stepWorld(start.w, near(dog), on);
    expect(mindOf(met, dog).metGame).toEqual({ toy: 'ball', tossed: true });
    // The other dog takes the toy.
    const taken: World = { ...met, toys: { ...met.toys, ball: { ...met.toys.ball!, heldBy: other } }, dogs: { ...met.dogs, [other]: { ...met.dogs[other]!, holding: 'ball' } } };
    // It is called over.
    for (const [w, first] of [[taken, []], [met, [{ kind: 'call', dog }]]] as [World, Intent[]][]) {
      const after = stepWorld(w, first, on);
      expect(mindOf(after, dog).routine.kind).not.toBe('toy');
      expect(mindOf(after, dog).metGame).toBeUndefined();
    }
  });

  it('a throw waiting for the dog does not count with another toy it sets down first', () => {
    const start = fetchedBy(21, 'close-up', (w, id) => { const r = mindOf(w, id).routine; return r.kind === 'toy' && r.stage === 'chase' && !w.toys.ball?.inFlight; })!;
    const { dog, on } = start, d = start.w.dogs[dog]!;
    let w: World = { ...start.w, dogs: { ...start.w.dogs, [dog]: { ...d, holding: 'rope' } }, toys: { ...start.w.toys, rope: { pos: d.pos, heldBy: dog, inFlight: null } } };
    const plays: string[] = [];
    for (let i = 0; i < 25 * SIM_HZ && !plays.includes('ball'); i++) {
      w = stepWorld(w, i === 0 ? near(dog) : [], on);
      const down = w.events.find((e) => e.kind === 'drop' && e.dog === dog);
      if (w.playerCareKinds?.some((k) => k.dog === dog && k.what === 'play')) plays.push(down?.kind === 'drop' ? down.toy : 'none');
    }
    expect(plays).toEqual(['ball']);
  });

  it('keeps no mark of a game in the room', () => {
    for (let seed = 21; seed <= 24; seed++) {
      const start = fetchedBy(seed, 'room');
      if (!start) continue;
      let { w } = start;
      for (let i = 0; i < 20 * SIM_HZ; i++) {
        w = stepWorld(w, i === 0 ? [{ kind: 'tap-dog', dog: start.dog }] : [], start.on);
        for (const id of roster) expect(mindOf(w, id)).not.toHaveProperty('metGame');
      }
    }
  }, 60_000);

  it('leaves no trace on a stroke in the room long after the visit', () => {
    for (const dog of roster) for (let seed = 1; seed <= 30; seed++) {
      let w = createWorld(ctx, { seed, roster });
      const end = (10 + 2 + 90) * SIM_HZ;
      for (let i = 0; i < end; i++) w = stepWorld(w, i === 0 ? hello(w) : visit(dog, i - 10 * SIM_HZ), ctx);
      // The same two seconds of stroking, without coming closer first.
      for (let i = 0; i <= 2 * SIM_HZ; i++) {
        w = stepWorld(w, visit(dog, i).filter((intent) => intent.kind === 'pet'), ctx);
        expect(mindOf(w, dog).routine.kind, `seed ${seed}`).not.toBe('attend');
        expect(mindOf(w, dog).closeUntil ?? 0, `seed ${seed}`).toBeLessThanOrEqual(w.t);
      }
    }
  }, 60_000);

  it('meets a stroke in the room as the room does, straight after the visit too', () => {
    for (const dog of roster) for (const gap of [0.1, 5, 15]) for (let seed = 1; seed <= 10; seed++) {
      let w = createWorld(ctx, { seed, roster });
      for (let i = 0; i < 12.1 * SIM_HZ; i++) w = stepWorld(w, i === 0 ? hello(w) : visit(dog, i - 10 * SIM_HZ), ctx);
      const stay = mindOf(w, dog).routine;
      w = endVisit(w);
      // What is left of its stay runs out by itself.
      expect(mindOf(w, dog).routine).toBe(stay);
      for (let i = 0; i < gap * SIM_HZ; i++) w = stepWorld(w, [], ctx);
      for (let i = 0; i <= 2 * SIM_HZ; i++) {
        w = stepWorld(w, visit(dog, i).filter((intent) => intent.kind === 'pet'), ctx);
        const { routine, closeUntil } = mindOf(w, dog);
        expect(closeUntil, `seed ${seed}`).toBeUndefined();
        if (routine.kind === 'attend' && stay.kind === 'attend') expect(routine.until, `seed ${seed}`).toBe(stay.until);
      }
      expect(endVisit(w)).toBe(w);
    }
  }, 60_000);

  it('comes round to the player past a toy lying right beside it', () => {
    let w = createWorld(ctx, { seed: 27, roster });
    const dog = roster[0]!;
    w = { ...w, toys: { macaron: { pos: { x: -0.05, z: -0.01 }, heldBy: null, inFlight: null } }, dogs: { ...w.dogs,
      [dog]: { ...w.dogs[dog]!, pos: { x: -0.2, z: 0.01 }, heading: -165 * Math.PI / 180 }, [roster[1]!]: { ...w.dogs[roster[1]!]!, pos: { x: 0.9, z: -0.3 } } } };
    w = stepWorld(w, [{ kind: 'tap-dog', dog }, { kind: 'attend', dog }], ctx);
    for (let t = 0; t < 4.5 * SIM_HZ; t++) w = stepWorld(w, [], ctx);
    const d = w.dogs[dog]!;
    expect(mindOf(w, dog).routine.kind).toBe('attend');
    expect(Math.abs(angleDelta(headingTo(d.pos, viewerPoint(ctx.layout)), d.heading))).toBeLessThan(Math.PI / 4);
  });

  it('the other dog does not settle between the player and the dog they are with', () => {
    const [dog, other] = [roster[1]!, roster[0]!];
    let w = createWorld(ctx, { seed: 42, roster });
    w = { ...w, toys: {}, dogs: { ...w.dogs,
      [dog]: { ...w.dogs[dog]!, pos: { x: 0.45, z: -0.5 }, heading: -0.4 },
      [other]: { ...(w.dogs[other] as SimDog), pos: { x: 0.38, z: 0.25 }, heading: 1.3, mind: { ...mindOf(w, other), routine: { kind: 'rest', posture: 'lie', goal: null, facing: 1.3, hold: 30, settledAt: null, until: 60 } } } as SimDog } };
    let between = 0, longest = 0;
    // It may walk past later, on its way elsewhere.
    for (let t = 0; t < 8 * SIM_HZ; t++) {
      w = stepWorld(w, t === 0 ? [{ kind: 'tap-dog', dog }, { kind: 'attend', dog }] : [], ctx);
      const a = w.dogs[dog]!.pos, v = viewerPoint(ctx.layout), p = w.dogs[other]!.pos;
      const long = Math.hypot(v.x - a.x, v.z - a.z), along = ((p.x - a.x) * (v.x - a.x) + (p.z - a.z) * (v.z - a.z)) / long;
      const off = Math.abs((p.x - a.x) * (v.z - a.z) - (p.z - a.z) * (v.x - a.x)) / long;
      between = along > 0 && along < long && off < 0.35 ? between + 1 : 0;
      longest = Math.max(longest, between);
    }
    expect(longest / SIM_HZ).toBeLessThan(6);
  });

  it('the other dog stays where it is once the visit is over, though the dog visited still rests there', () => {
    const [dog, other] = [roster[1]!, roster[0]!];
    const play = (over: boolean) => {
      let w = createWorld(ctx, { seed: 42, roster });
      w = { ...w, toys: {}, dogs: { ...w.dogs,
        [dog]: { ...w.dogs[dog]!, pos: { x: 0.45, z: -0.55 }, heading: -0.4 },
        [other]: { ...(w.dogs[other] as SimDog), pos: { x: 0.38, z: 0.3 }, heading: 0, mind: { ...mindOf(w, other), routine: { kind: 'idle', until: 60 } } } as SimDog } };
      w = stepWorld(w, [{ kind: 'tap-dog', dog }, { kind: 'attend', dog }], ctx);
      if (over) w = endVisit(w);
      let asked = false;
      for (let t = 0; t < 4 * SIM_HZ; t++) {
        w = stepWorld(w, [], ctx);
        asked ||= mindOf(w, other).routine.kind === 'space';
      }
      expect(mindOf(w, dog).routine.kind).toBe('attend');
      return asked;
    };
    expect(play(false)).toBe(true);
    expect(play(true)).toBe(false);
  });

  it('keeps room for both whole bodies through sixty visits, from the moment they are clear of each other', () => {
    const packs = new Map(DOG_PACKS.map((p) => [p.id, wholeBody(p)]));
    const space = (d: DogState) => ({ pos: d.pos, heading: d.heading, footprint: headSpace(packs.get(d.id)!, d.holding !== null, HEAD_DOWN.has(d.action)) });
    let beside = 0;
    for (let seed = 1; seed <= 12; seed++) {
      let w = createWorld(ctx, { seed, roster });
      for (let index = 0; index < 5; index++) {
        const dog = roster[(seed + index) % roster.length]!;
        const start = (5 + 36 * index) * SIM_HZ;
        while (w.tick < start) w = stepWorld(w, [], ctx);
        let clear = false;
        for (let t = 0; t <= 20 * SIM_HZ; t++) {
          const stroke: Intent[] = t <= 6 * SIM_HZ && t % 15 === 0 ? [{ kind: 'pet', dog, phase: t === 0 ? 'start' : t === 6 * SIM_HZ ? 'end' : 'move', region: 'head', strokeSpeed: 80 }] : [];
          w = stepWorld(w, t === 0 ? [{ kind: 'tap-dog', dog }, { kind: 'attend', dog }, ...stroke] : stroke, ctx);
          const gap = clearance(space(w.dogs[roster[0]!]!), space(w.dogs[roster[1]!]!));
          if (!clear && t === 0 && gap < FOOTPRINT_GAP_M) beside++;
          clear ||= gap >= FOOTPRINT_GAP_M;
          // (A head coming down to sniff or pick up takes some of the 3 cm.)
          if (clear) expect(gap, `seed ${seed}, visit ${index + 1}, step ${t}`).toBeGreaterThan(0.01);
        }
        expect(clear, `seed ${seed}, visit ${index + 1}`).toBe(true);
      }
    }
    expect(beside).toBeGreaterThan(0);
  }, 60_000);
});
