import { describe, expect, it } from 'vitest';
import { DOG_PACKS } from '../dogs/registry';
import { clearance, FOOTPRINT_GAP_M, HEAD_DOWN, headSpace, wholeBody } from './footprint';
import type { SimDog } from './state';
import { fakeContext } from './testing';
import { SIM_HZ, type DogState, type Intent, type World } from './types';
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
function visit(dog: string, t: number): Intent[] {
  if (t < 0 || t > 2 * SIM_HZ) return [];
  const stroke: Intent = { kind: 'pet', dog, region: 'back', strokeSpeed: 120, phase: t === 0 ? 'start' : t === 2 * SIM_HZ ? 'end' : 'move' };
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
