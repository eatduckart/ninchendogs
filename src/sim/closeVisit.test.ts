import { describe, expect, it } from 'vitest';
import { DOG_PACKS } from '../dogs/registry';
import { clearance, FOOTPRINT_GAP_M, HEAD_DOWN, headSpace, wholeBody } from './footprint';
import { angleDelta, headingTo } from './math';
import { viewerPoint } from './plan';
import type { SimDog } from './state';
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
