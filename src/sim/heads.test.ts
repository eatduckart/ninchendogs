import { describe, expect, it } from 'vitest';
import { DOG_PACKS } from '../dogs/registry';
import type { DogPack } from '../dogs/types';
import { TOY_IDS, type ToyId } from '../game/ids';
import { clearance, FOOTPRINT_GAP_M, HEAD_DOWN, headReach, headSpace, type Placed } from './footprint';
import { distance, forwardOf, headingTo } from './math';
import { nextRandom } from './rng';
import type { Routine, SimDog } from './state';
import { fakeContext, randomPlay } from './testing';
import { SIM_DT, type Intent, type LookTarget, type Vec2, type World } from './types';
import { createWorld, stepWorld } from './world';

/**
 * Two dogs never pass into each other as they are drawn. Each dog's head as drawn, ears and coat
 * included, is measured from its shipped model in every clip, mood and look (DogPack.head; engine.test.ts
 * holds every drawn head within FOOTPRINT_GAP_M / 2 of its head space, footprint.ts headSpace: its body
 * widened to its head and reaching as far as its head does, up or down as it is shown). So two head spaces
 * FOOTPRINT_GAP_M apart keep the drawn heads apart, and a head from the other dog's body.
 */
const space = (dog: SimDog, pack: DogPack): Placed =>
  ({ pos: dog.pos, heading: dog.heading, footprint: headSpace(pack, dog.holding !== null, HEAD_DOWN.has(dog.action)) });

/** The free room between the two dogs as drawn, heads included (each drawn head may reach FOOTPRINT_GAP_M / 2 past its space). */
const headGap = (x: SimDog, px: DogPack, y: SimDog, py: DogPack): number => clearance(space(x, px), space(y, py)) - FOOTPRINT_GAP_M;

/** Where its head reaches furthest ahead, up. */
const noseOf = (dog: SimDog, pack: DogPack): Vec2 => {
  const f = forwardOf(dog.heading), reach = headReach(pack).reachM;
  return { x: dog.pos.x + f.x * reach, z: dog.pos.z + f.z * reach };
};

/** Held up this close to another dog (head spaces): a dog pressing up against it. */
const PRESS_M = FOOTPRINT_GAP_M + 0.03;

const seeded = (seed: number): (() => number) => {
  let s = seed >>> 0 || 1;
  return () => {
    const [u, next] = nextRandom(s);
    s = next;
    return u;
  };
};

/** Busy toss play: a toss about every second and a half, calls and meals between, so dogs meet over toys. */
function tossPlay(seed: number, roster: readonly string[]): (w: World) => readonly Intent[] {
  const draw = seeded(seed);
  return () => {
    const u = draw();
    if (u < 0.011) return [{ kind: 'toss-toy', toy: TOY_IDS[Math.floor(draw() * TOY_IDS.length)] as ToyId, to: { x: draw() * 3 - 1.5, z: draw() * 2.4 - 1.3 } }];
    if (u < 0.014) return [{ kind: 'call', dog: roster[Math.floor(draw() * roster.length)] as string }];
    if (u < 0.0145) return [{ kind: 'serve-food', food: 'kibble' }];
    return [];
  };
}

const packOf = (id: string): DogPack => DOG_PACKS.find((p) => p.id === id) as DogPack;

/**
 * Whether a standing dog's hold grew this step: held up short of its goal (Mind.stuck), or a turn on the
 * spot held (Mind.turnHeldFor). (A dog sitting down, lying down or getting up is not pressing on.)
 */
const holdGrew = (before: SimDog, after: SimDog): boolean =>
  after.posture === 'stand' && after.posturePhase === null &&
  ((after.mind.stuck?.seconds ?? 0) > (before.mind.stuck?.seconds ?? 0) || after.mind.turnHeldFor > before.mind.turnHeldFor);

describe('two dogs as they are drawn', () => {
  it('never put a head into the other dog, in busy toss play and in random play, and never stay pressed up against each other for more than a moment', () => {
    const roster = DOG_PACKS.map((p) => p.id);
    const ctx = fakeContext(DOG_PACKS);
    let least = Infinity, steps = 0, longestPress = 0, where = '';
    const problems: string[] = [];
    for (const [mode, play] of [['toss', tossPlay], ['random', randomPlay]] as const) {
      for (let seed = 1; seed <= 12; seed++) {
        let w = createWorld(ctx, { seed, roster });
        const intents = play(seed * 131, roster);
        // Each dog's own wait, while the two are pressed together.
        const pressed = new Map<string, number>();
        for (let step = 0; step < 60 * 90; step++) {
          const before = w;
          w = stepWorld(w, intents(w), ctx);
          const [x, y] = roster.map((id) => w.dogs[id] as SimDog) as [SimDog, SimDog];
          const g = headGap(x, packOf(x.id), y, packOf(y.id));
          steps++;
          if (g < least) least = g;
          if (g < -0.001 && problems.length < 8) problems.push(`${mode}, seed ${seed}, t ${w.t.toFixed(2)}: ${x.action} and ${y.action}, ${(g * 100).toFixed(1)} cm`);
          // Held up (short of its goal, or in a turn) with the other dog right there: pressing up against it.
          const holding = roster.some((id) => holdGrew(before.dogs[id] as SimDog, w.dogs[id] as SimDog));
          for (const id of roster) {
            const was = before.dogs[id] as SimDog, now = w.dogs[id] as SimDog, held = holdGrew(was, now);
            // Going on to another kind of routine while held up is a new wait of its own, counted afresh.
            const so = held && was.mind.routine.kind !== now.mind.routine.kind ? 0 : pressed.get(id) ?? 0;
            const s = holding && g + FOOTPRINT_GAP_M < PRESS_M ? so + 1 : 0;
            pressed.set(id, s);
            if (held && s * SIM_DT > longestPress) { longestPress = s * SIM_DT; where = `${mode}, seed ${seed}, t ${w.t.toFixed(2)}`; }
          }
        }
      }
    }
    console.info(`least room between the two dogs as drawn: ${(least * 100).toFixed(1)} cm over ${steps} steps; longest pressed up against the other ${longestPress.toFixed(2)} s (${where})`);
    expect(steps).toBeGreaterThan(120_000);
    expect(problems).toEqual([]);
    // Held up right against the other dog, it goes round or steps calmly back within about a second (brain.ts PRESS_S).
    expect(longestPress, where).toBeLessThanOrEqual(1.2);
  }, 120_000);

  /** Two dogs placed as in a scene from the audit, with routines given; the rest of the world as it starts. */
  const scene = (o: {
    readonly a: { readonly id: string; readonly pos: Vec2; readonly heading: number; readonly routine: Routine; readonly holding?: ToyId };
    readonly b: { readonly id: string; readonly pos: Vec2; readonly heading: number; readonly routine: Routine };
    readonly toys: World['toys'];
  }): World => {
    const ctx = fakeContext(DOG_PACKS);
    const w = createWorld(ctx, { seed: 5, roster: DOG_PACKS.map((p) => p.id) });
    const put = (d: typeof o.a | typeof o.b): SimDog => {
      const dog = w.dogs[d.id] as SimDog;
      const holding = 'holding' in d ? d.holding ?? null : null;
      return { ...dog, pos: d.pos, heading: d.heading, speed: 0, holding, mind: { ...dog.mind, routine: d.routine } };
    };
    return { ...w, dogs: { [o.a.id]: put(o.a), [o.b.id]: put(o.b) }, toys: o.toys };
  };

  it('a dog going for a toy lying just past the other dog\'s head never turns its head across that dog\'s face: it tries the toy from the other sides, and lets it be in time', () => {
    // The scene from the audit: one dog has turned to watch the other, which goes for a toy lying past its head.
    for (const [watcher, fetcher] of [[DOG_PACKS[0], DOG_PACKS[1]], [DOG_PACKS[1], DOG_PACKS[0]]] as [DogPack, DogPack][]) {
      const ctx = fakeContext(DOG_PACKS);
      let w = scene({
        a: { id: watcher.id, pos: { x: 0.0, z: 0.25 }, heading: 2.4, routine: { kind: 'watch', target: fetcher.id, until: 30 } },
        b: { id: fetcher.id, pos: { x: 0.45, z: 0.75 }, heading: -2.8, routine: { kind: 'toy', toy: 'purple-chicken', stage: 'chase', toPlayer: true, detour: null, points: [], leg: 0, teased: false, stageUntil: 0, until: 40 } },
        toys: { 'purple-chicken': { pos: { x: -0.05, z: -0.12 }, heldBy: null, inFlight: null } },
      });
      let least = Infinity, across = 0, leftAt = -1;
      for (let step = 0; step < 60 * 10; step++) {
        w = stepWorld(w, [], ctx);
        const a = w.dogs[watcher.id] as SimDog, b = w.dogs[fetcher.id] as SimDog;
        least = Math.min(least, headGap(a, watcher, b, fetcher));
        // Its head never aims at the toy through the other dog's face (looking at the toy past the other's head while close).
        const look: LookTarget | null = b.lookAt;
        if (look !== null && typeof look === 'object' && 'toy' in look && distance(noseOf(a, watcher), noseOf(b, fetcher)) < 0.35) {
          const toy = w.toys[look.toy];
          if (toy && Math.abs(headingTo(b.pos, toy.pos) - headingTo(b.pos, a.pos)) < 0.3) across++;
        }
        const r = b.mind.routine;
        if (leftAt < 0 && (r.kind !== 'toy' || r.stage !== 'chase')) leftAt = w.t;
      }
      expect(least, 'the dog fetching the toy').toBeGreaterThanOrEqual(-0.001);
      expect(across, 'the dog fetching the toy').toBe(0);
      // It tries the toy from each other side in turn (fetch.ts pickupStand; here the bed's rim, the bowls
      // and the other dog close every way round), then lets it be: picked up, or let be, within the scene.
      expect(leftAt, 'the dog fetching the toy').toBeGreaterThan(0);
      expect(leftAt, 'the dog fetching the toy').toBeLessThan(10);
    }
  });

  it('a dog carrying a toy home past another standing in its way sets it down with its head clear of the other dog', () => {
    // The scene from the audit (on main): one dog carries the ball toward its place by the player; the
    // other stands in its way, going for the rope that lies behind the carrier.
    for (const [carrier, other] of [[DOG_PACKS[0], DOG_PACKS[1]], [DOG_PACKS[1], DOG_PACKS[0]]] as [DogPack, DogPack][]) {
      const ctx = fakeContext(DOG_PACKS);
      let w = scene({
        a: { id: carrier.id, pos: { x: 0.1, z: -0.35 }, heading: 0.1, holding: 'ball', routine: { kind: 'toy', toy: 'ball', stage: 'carry', toPlayer: true, detour: null, points: [], leg: 0, teased: false, stageUntil: 0, until: 40 } },
        b: { id: other.id, pos: { x: 0.18, z: 0.3 }, heading: Math.PI - 0.1, routine: { kind: 'toy', toy: 'rope', stage: 'chase', toPlayer: true, detour: null, points: [], leg: 0, teased: false, stageUntil: 0, until: 40 } },
        toys: { ball: { pos: { x: 0.1, z: -0.1 }, heldBy: carrier.id, inFlight: null }, rope: { pos: { x: 0.0, z: -0.9 }, heldBy: null, inFlight: null } },
      });
      let least = Infinity;
      for (let step = 0; step < 60 * 12; step++) {
        w = stepWorld(w, [], ctx);
        const a = w.dogs[carrier.id] as SimDog, b = w.dogs[other.id] as SimDog;
        least = Math.min(least, headGap(a, carrier, b, other));
      }
      expect(least, 'the dog carrying the toy').toBeGreaterThanOrEqual(-0.001);
      // The ball is set down somewhere (on the way, or at the player's feet), never inside either dog.
      expect(w.toys.ball?.heldBy ?? null).toBeNull();
    }
  });
});
