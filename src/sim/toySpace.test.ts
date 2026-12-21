import { describe, expect, it } from 'vitest';
import { DOG_PACKS } from '../dogs/registry';
import { resolveAction, type DogPack } from '../dogs/types';
import { TOY_IDS, type ToyId } from '../game/ids';
import { HOME } from '../scenes/home/layout';
import { contactCue } from './body';
import { mouthPoint } from './fetch';
import { clearance, footprint, type Placed } from './footprint';
import { angleDelta, distance, headingTo } from './math';
import { nextRandom } from './rng';
import type { SimDog } from './state';
import { fakeContext, fakePack, mealFitPack, randomPlay } from './testing';
import { arcFloorPoint, arcLift, flightPoint } from './tossArc';
import { propVolumes, TOY_SIZE_M } from './tossPath';
import { NUDGE_AHEAD_RAD, NUDGE_FRONT_RAD, NUDGE_MEET_M, NUDGE_TURN_MAX_DEG, nudgeNoseGap, RESTING_TOY } from './toyBodies';
import type { Intent, ToyFlight, World } from './types';
import { createWorld, stepWorld } from './world';

/**
 * Toys among toys and furniture, in busy play (the toss audit's review: toys landing in and sliding
 * through each other, scraping the basket, a set-down toy travelling back through the dog that let it
 * go and out by its tail, and a nudge that looked like a kick).
 */
const SAMPLES = 60;
const DEG = Math.PI / 180;

const seeded = (seed: number): (() => number) => {
  let s = seed >>> 0 || 1;
  return () => {
    const [u, next] = nextRandom(s);
    s = next;
    return u;
  };
};

/** Busy toss play over random play: a toss every couple of seconds, often of a toy a dog has just brought back. */
function busyPlay(seed: number, roster: readonly string[]): (w: World) => readonly Intent[] {
  const draw = seeded(seed * 7919);
  const rest = randomPlay(seed * 31, roster);
  return (w) => {
    if (draw() < 0.009) return [{ kind: 'toss-toy', toy: TOY_IDS[Math.floor(draw() * TOY_IDS.length)] as ToyId, to: { x: draw() * 2.2 - 1.1, z: draw() * 1.6 - 1.1 } }];
    return rest(w);
  };
}

interface Seen {
  readonly lyingPairs: number;
  readonly flights: number;
  readonly drops: number;
  readonly nudges: number;
  /** The farthest a nudging dog's mouth was from the edge of the toy as it moved (negative: the nose came into a long toy's reach). */
  readonly farthest: number;
  /** Set down straight below the mouth, facing a wall or the furniture right ahead. */
  readonly downs: number;
}

const lyingOut = (w: World): ToyId[] => TOY_IDS.filter((id) => {
  const t = w.toys[id];
  return t !== undefined && t.heldBy === null && !t.inFlight;
});

const placed = (pack: DogPack, d: SimDog): Placed => ({ pos: d.pos, heading: d.heading, footprint: footprint(pack, d.holding !== null) });

/** Calm fetch: a toy tossed every few seconds, and nothing else, so dogs bring toys back and set them down at the player's feet. */
function calmFetch(seed: number): (w: World) => readonly Intent[] {
  const draw = seeded(seed * 104729);
  return (w) => (w.tick % 300 === 120 ? [{ kind: 'toss-toy', toy: TOY_IDS[Math.floor(draw() * TOY_IDS.length)] as ToyId, to: { x: draw() * 2.2 - 1.1, z: draw() * 1.6 - 1.1 } }] : []);
}

/** Runs play (busy by default) and checks every toy at every step; returns how much it saw. */
function watchToys(packs: readonly DogPack[], seeds: number, seconds: number, play: (seed: number, roster: readonly string[]) => (w: World) => readonly Intent[] = busyPlay, mode?: 'walk-on'): Seen {
  const ctx = fakeContext(packs, mode ? { features: { 'move.toys': mode } } : {});
  const roster = packs.map((p) => p.id);
  const packOf = (id: string): DogPack => ctx.packs.get(id) as DogPack;
  const props = propVolumes(HOME);
  let lyingPairs = 0, flights = 0, drops = 0, nudges = 0, downs = 0, farthest = -Infinity;
  for (let seed = 1; seed <= seeds; seed++) {
    let w = createWorld(ctx, { seed, roster });
    const input = play(seed, roster);
    /** The last time each toy was set down, by whom and where. */
    const setDown = new Map<ToyId, { dog: string; t: number; at: { x: number; z: number } }>();
    for (let step = 0; step < seconds * 60; step++) {
      const next = stepWorld(w, input(w), ctx);
      const where = `seed ${seed}, t ${next.t.toFixed(2)}`;
      // No two toys lying out ever lie into each other.
      const out = lyingOut(next);
      for (let i = 0; i < out.length; i++) {
        for (let j = i + 1; j < out.length; j++) {
          const a = out[i] as ToyId, b = out[j] as ToyId;
          lyingPairs++;
          expect(distance(next.toys[a]!.pos, next.toys[b]!.pos), `${where}: ${a} and ${b}`).toBeGreaterThanOrEqual(TOY_SIZE_M[a] + TOY_SIZE_M[b] - 1e-9);
        }
      }
      for (const id of TOY_IDS) {
        const was = w.toys[id], now = next.toys[id];
        if (!was || !now) continue;
        // A toy set down: in front of the muzzle that held it, outside that dog, never back through it.
        if (was.heldBy !== null && now.heldBy === null) {
          drops++;
          const dog = next.dogs[was.heldBy] as SimDog;
          const pack = packOf(dog.id);
          const self = placed(pack, dog);
          const mouth = mouthPoint(dog.pos, dog.heading, pack);
          const fp = footprint(pack, false);
          if (clearance(self, { pos: now.pos, heading: 0, footprint: { ...RESTING_TOY, halfWidth: 0 } }) < 0 || distance(now.pos, mouth) < 0.03) {
            // Facing a wall or the furniture right ahead: straight down from its mouth (just off the edge
            // of a bowl or a bed's rim its head is over), never back under its chest.
            expect(distance(now.pos, mouth), `${where}: ${id} set down`).toBeLessThanOrEqual(0.1);
            const along = (now.pos.x - dog.pos.x) * Math.sin(dog.heading) + (now.pos.z - dog.pos.z) * Math.cos(dog.heading);
            expect(along, `${where}: ${id} set down under its chest`).toBeGreaterThanOrEqual(fp.front - fp.halfWidth / 2);
            downs++;
          } else {
            const along = (now.pos.x - dog.pos.x) * Math.sin(dog.heading) + (now.pos.z - dog.pos.z) * Math.cos(dog.heading);
            expect(along, `${where}: ${id} set down ahead of the muzzle`).toBeGreaterThan(fp.front + fp.halfWidth);
            expect(Math.abs(angleDelta(dog.heading, headingTo(dog.pos, now.pos))), `${where}: ${id} set down in front`).toBeLessThan(40 * DEG);
          }
          setDown.set(id, { dog: dog.id, t: next.t, at: dog.pos });
        }
        // Every new way a toy goes (a toss, a hop, a roll back or in, a nudge): clear of every toy lying out and of the furniture.
        const fresh: ToyFlight[] = [];
        if (now.inFlight && now.inFlight !== was.inFlight && now.inFlight !== was.then) fresh.push(now.inFlight);
        if (now.then && now.then !== was.then) fresh.push(now.then);
        const reach = TOY_SIZE_M[id];
        for (const f of fresh) {
          flights++;
          const others = lyingOut(next).filter((o) => o !== id);
          const base = 0;
          for (let i = 0; i <= SAMPLES; i++) {
            const u = i / SAMPLES;
            const at = arcFloorPoint(f, u), lift = arcLift(f, u) + base;
            for (const o of others) {
              const t = next.toys[o]!;
              const need = Math.min(reach + TOY_SIZE_M[o], distance(f.from, t.pos));
              if (lift < 0.16) expect(distance(at, t.pos), `${where}: ${id} through ${o}, ${i}/${SAMPLES}`).toBeGreaterThanOrEqual(need - 1e-6);
            }
            for (const p of props) {
              if (lift >= p.height + reach) continue;
              const gapAt = (q: { readonly x: number; readonly z: number }): number => p.kind === 'round'
                ? distance(q, p.at) - p.r
                : Math.hypot(Math.max(p.minX - q.x, 0, q.x - p.maxX), Math.max(p.minZ - q.z, 0, q.z - p.maxZ));
              // (From a spot it starts nearer the furniture than that, it only ever moves away: tossPath clearOfProps.)
              expect(gapAt(at), `${where}: ${id} into ${p.kind === 'round' ? 'a bowl, bed or the basket' : 'the sofa'}, ${i}/${SAMPLES}`).toBeGreaterThanOrEqual(Math.min(reach, gapAt(f.from)) - 1e-6);
            }
          }
        }
        // A nudge: a push of a dog's nose, the toy sliding (or the ball rolling) a short way on from it.
        const nudge = now.inFlight && now.inFlight !== was.inFlight && !was.inFlight && was.heldBy === null && !now.then && !now.sight ? now.inFlight : null;
        if (nudge) {
          nudges++;
          // The dog that nosed it: the one that set out to (Mind.nudge), its mouth nearest the toy, showing its
          // reach down to the floor (its pickup clip; a pack whose clip has no contact cue makes contact as it ends).
          const mouthOf = (d: SimDog): { x: number; z: number } => mouthPoint(d.pos, d.heading, packOf(d.id));
          const nosers = roster.map((d) => next.dogs[d] as SimDog).filter((d) => d.mind.nudge?.toy === id);
          expect(nosers.length, `${where}: ${id} moves with no dog nosing it`).toBeGreaterThan(0);
          const pusher = [...nosers].sort((a, b) => distance(mouthOf(a), was.pos) - distance(mouthOf(b), was.pos))[0] as SimDog;
          if (contactCue(packOf(pusher.id), 'pickup') !== null) expect(pusher.action, `${where}: ${id} pushed`).toBe(resolveAction(packOf(pusher.id), 'pickup'));
          const fp = footprint(packOf(pusher.id), pusher.holding !== null);
          // In front of it, turned to it, its own mouth empty.
          expect(Math.abs(angleDelta(pusher.heading, headingTo(pusher.pos, was.pos))), `${where}: ${id} nosed from its flank`).toBeLessThanOrEqual(NUDGE_FRONT_RAD + 1e-9);
          expect(pusher.holding, `${where}: ${id} nosed aside with a toy in its mouth`).toBeNull();
          // Its nose meets the toy (the review of the fixes: the toy used to roll off 17 to 34 cm from the
          // mouth, its nose down at empty floor): its mouth within the toy's reach of its middle, straight ahead.
          const mouth = mouthOf(pusher);
          const gap = distance(mouth, was.pos);
          farthest = Math.max(farthest, gap - TOY_SIZE_M[id]);
          expect(gap, `${where}: ${id} nosed from ${(gap * 100).toFixed(1)} cm`).toBeLessThanOrEqual(nudgeNoseGap(id) + NUDGE_MEET_M + 1e-9);
          if (gap > 0.02) expect(Math.abs(angleDelta(pusher.heading, headingTo(mouth, was.pos))), `${where}: ${id} off to one side of its nose`).toBeLessThanOrEqual(NUDGE_AHEAD_RAD + 1e-9);
          // Along the floor, never turning over, and from the moment its nose meets it, never before.
          expect(nudge.arc, `${where}: ${id} nudged`).toBe(0);
          expect(nudge.motion === 'roll' || nudge.motion === 'slide', `${where}: ${id} nudged`).toBe(true);
          for (let i = 0; i <= SAMPLES; i++) expect(flightPoint(nudge, nudge.startedAt + (nudge.duration * i) / SAMPLES).spin).toBe(0);
          expect(nudge.startedAt, `${where}: ${id} moves before the nose meets it`).toBeCloseTo(next.t, 9);
          // A short way on from its nose: never back toward its tail, never turned more than NUDGE_TURN_MAX_DEG.
          const length = distance(nudge.from, nudge.to);
          expect(length).toBeGreaterThanOrEqual(0.2 - 1e-9);
          expect(length).toBeLessThanOrEqual(0.5 + 1e-9);
          const back = (nudge.to.x - nudge.from.x) * Math.sin(pusher.heading) + (nudge.to.z - nudge.from.z) * Math.cos(pusher.heading);
          expect(back, `${where}: ${id} nosed back toward its tail`).toBeGreaterThanOrEqual(-1e-9);
          const tip = fp.front + fp.halfWidth;
          const nose = { x: pusher.pos.x + Math.sin(pusher.heading) * tip, z: pusher.pos.z + Math.cos(pusher.heading) * tip };
          const push = distance(nose, was.pos) > 0.02 ? headingTo(nose, was.pos) : pusher.heading;
          expect(Math.abs(angleDelta(push, headingTo(nudge.from, nudge.to))) / DEG, `${where}: ${id} turned off its nose`).toBeLessThanOrEqual(NUDGE_TURN_MAX_DEG + 1e-6);
          // Never the toy it has just set down, while it still stands by it.
          const last = setDown.get(id);
          if (last && last.dog === pusher.id && next.t - last.t < 2) expect(distance(pusher.pos, last.at), `${where}: ${id} nosed just after setting it down`).toBeGreaterThanOrEqual(0.4);
        }
      }
      w = next;
    }
  }
  return { lyingPairs, flights, drops, nudges, downs, farthest };
}

describe('toys among toys and furniture, in busy play', () => {
  it.each([undefined, 'walk-on'] as const)('toys stay apart, set-downs are forward and only a nose nudges a toy (floor toys %s)', (mode) => {
    const seen = watchToys(DOG_PACKS, 6, 90, busyPlay, mode);
    expect(seen.flights).toBeGreaterThan(200);
    // (A new toy every couple of seconds, and a dog after one waits for it to come nearly down before it
    // closes in, so few fetches finish here: the calm fetch below sets toys down at length.)
    expect(seen.drops).toBeGreaterThan(1);
    expect(seen.lyingPairs).toBeGreaterThan(10000);
    console.info(`two dogs: ${seen.flights} toy flights, ${seen.drops} set down (${seen.downs} straight down, facing a wall), ${seen.nudges} nudges (mouth at most ${(seen.farthest * 100).toFixed(1)} cm past a toy's edge), ${seen.lyingPairs} pairs of toys lying out checked`);
  }, 120_000);

  it('the same in calm fetch, toy after toy brought back and set down', () => {
    const seen = watchToys(DOG_PACKS, 6, 90, calmFetch);
    expect(seen.drops).toBeGreaterThan(30);
    console.info(`calm fetch: ${seen.flights} toy flights, ${seen.drops} set down (${seen.downs} straight down, facing a wall), ${seen.nudges} nudges (mouth at most ${(seen.farthest * 100).toFixed(1)} cm past a toy's edge)`);
  }, 120_000);

  it.each([undefined, 'walk-on'] as const)('the same with three dogs, a big one among them (floor toys %s)', (mode) => {
    const packs = [fakePack('a', 'steady', { radius: 0.22, gripReachM: 0.24 }), mealFitPack('b', 'food-lover', { gripReachM: 0.23 }), fakePack('c', 'picky')];
    const seen = watchToys(packs, 5, 90, busyPlay, mode);
    expect(seen.flights).toBeGreaterThan(150);
    if (!mode) expect(seen.nudges).toBeGreaterThan(0);
    else expect(seen.lyingPairs).toBeGreaterThan(10000);
    console.info(`three dogs: ${seen.flights} toy flights, ${seen.drops} set down (${seen.downs} straight down, facing a wall), ${seen.nudges} nudges (mouth at most ${(seen.farthest * 100).toFixed(1)} cm past a toy's edge)`);
  }, 120_000);
});
