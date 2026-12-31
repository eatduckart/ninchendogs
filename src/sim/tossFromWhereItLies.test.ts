import { describe, expect, it } from 'vitest';
import { DOG_PACKS } from '../dogs/registry';
import type { DogPack } from '../dogs/types';
import { TOY_IDS, type ToyId } from '../game/ids';
import { blendFit, fitFarFraming, fitNearFraming } from '../scenes/home/camera';
import { HOME, type HomeLayout } from '../scenes/home/layout';
import { distance } from './math';
import { isFree } from './navigation';
import { nextRandom } from './rng';
import type { SimDog } from './state';
import { fakeContext } from './testing';
import {
  coveredByDog, hiddenBehindDog, lyingToys, pickupRoom, tossBody, tossLaunches, tossPath, tossView, TOY_SIZE_M, VIEW_ASPECT, type TossBody,
} from './tossPath';
import type { Intent, TossCamera, Vec2, World } from './types';
import { createWorld, stepWorld } from './world';

/**
 * Round 3's recorded tosses: a third of the taps in the follow framing, and one in six in the wide one,
 * were declined ("No clear spot") with open floor in view; a toy lying in plain view by the basket
 * vanished and came up from the player's hand; a toy set down by a bed's rim could never be tossed
 * again. A toss of a toy lying where any of it shows goes from where it lies (a hop, a roll back to
 * the hand, or a short roll aside and a hop), and every toss lands where a dog can stand to pick it up.
 */

const wide: TossCamera = { aspect: VIEW_ASPECT, zoom: 1, pan: 0, goal: null };
const wideFit = blendFit(fitNearFraming(VIEW_ASPECT, HOME), fitFarFraming(VIEW_ASPECT, HOME), 1, 0);
const packOf = (id: string): DogPack => DOG_PACKS.find((p) => p.id === id) as DogPack;
const radius = Math.max(...DOG_PACKS.map((p) => p.radius));

/** Both dogs placed (standing at ease, idle) and the toys as given. */
function room(placed: Record<string, { readonly pos: Vec2; readonly heading: number }>, toys: World['toys']): { world: World; ctx: ReturnType<typeof fakeContext> } {
  const ctx = fakeContext(DOG_PACKS);
  const w = createWorld(ctx, { seed: 2, roster: DOG_PACKS.map((p) => p.id) });
  const dogs: Record<string, SimDog> = {};
  for (const id of w.order) {
    const d = w.dogs[id] as SimDog;
    const p = placed[id] ?? { pos: d.pos, heading: d.heading };
    dogs[id] = { ...d, pos: p.pos, heading: p.heading, mind: { ...d.mind, routine: { kind: 'idle', until: 100 } } };
  }
  return { ctx, world: { ...w, dogs, toys } };
}

const bodiesOf = (w: World): TossBody[] => w.order.map((id) => tossBody(packOf(id), w.dogs[id] as SimDog, HOME));

describe('a toy lying where the player can see any of it', () => {
  it('goes from where it lies when tossed, never vanishing from there to come up from the hand', () => {
    // A toy just behind a standing dog, partly hidden by it: the line of sight to its middle passes the
    // dog, but some of it shows. Round 3: the purple chicken lying in view by the basket vanished.
    const [first] = DOG_PACKS as unknown as [DogPack];
    let checked = 0;
    for (const dx of [-0.32, -0.26, 0.26, 0.32]) {
      for (const dz of [-0.2, -0.26, -0.32]) {
        const dogAt: Vec2 = { x: 0, z: -0.1 }, toyAt: Vec2 = { x: dx, z: -0.1 + dz };
        const { world, ctx } = room({ [first.id]: { pos: dogAt, heading: Math.PI / 2 }, [DOG_PACKS[1]!.id]: { pos: { x: 0.9, z: 0.6 }, heading: 0 } },
          { ball: { pos: toyAt, heldBy: null, inFlight: null } });
        const bodies = bodiesOf(world);
        if (!hiddenBehindDog(toyAt, wideFit, VIEW_ASPECT, bodies) || coveredByDog(toyAt, wideFit, VIEW_ASPECT, bodies, TOY_SIZE_M.ball)) continue;
        checked++;
        const next = stepWorld(world, [{ kind: 'toss-toy', toy: 'ball', to: { x: -0.6, z: -0.4 }, camera: wide }], ctx);
        const f = next.toys.ball?.inFlight;
        if (!f) {
          // (Or it waits its turn: never gone from where it lay meanwhile.)
          expect(next.toys.ball?.pos, `${dx}, ${dz}`).toEqual(toyAt);
          continue;
        }
        expect(f.from, `${dx}, ${dz}`).toEqual(toyAt);
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('lying by a bed\'s rim, it can still be tossed: it only ever moves away from the furniture', () => {
    // Round 3's model: a toy set down 6 cm from the second bed's rim had no clear way at all, even in an
    // empty room, so every tap of it was declined.
    const ball: Vec2 = { x: 1.0 - 0.36 - TOY_SIZE_M.ball - 0.01, z: 0.15 };
    const { world } = room({ [DOG_PACKS[0]!.id]: { pos: { x: -0.8, z: -0.6 }, heading: 0 }, [DOG_PACKS[1]!.id]: { pos: { x: -0.4, z: -0.7 }, heading: 0 } },
      { ball: { pos: ball, heldBy: null, inFlight: null } });
    const path = tossPath({ x: 0, z: -0.3 }, radius, HOME, bodiesOf(world), { camera: wide, lying: ball, toy: 'ball', toys: [] });
    expect(path).not.toBeNull();
    expect(path!.from).toEqual(path!.back ? path!.back.to : ball);
  });

  const shortRoll = {
    [DOG_PACKS[0].id]: { pos: { x: 0.647537922859192, z: 0.4267003297805786 }, heading: 4.98566737651825 },
    [DOG_PACKS[1].id]: { pos: { x: -0.6155798435211182, z: 0.21182019114494322 }, heading: 1.4680255222320557 },
  };
  const toyAt = { x: 0.45600244998931894, z: 0.22405529022216797 };

  it('keeps the short roll aside for Toy and starts a drag of the same rope at the hand', () => {
    const { world, ctx } = room(shortRoll, { rope: { pos: toyAt, heldBy: null, inFlight: null } });
    const on = fakeContext(DOG_PACKS, { features: { 'play.dragToss': 'drag' } });
    const button = { kind: 'toss-toy', toy: 'rope', to: { x: 0, z: -0.3 }, camera: wide } as const;
    const ordinary = stepWorld(world, [button], ctx);
    expect(ordinary.toys.rope?.then).toBeTruthy();
    expect(stepWorld(world, [button], on)).toEqual(ordinary);
    const tossed = stepWorld(world, [{ ...button, aim: button.to }], on).toys.rope!;
    expect(tossed.then).toBeFalsy();
    expect(tossed.inFlight!.arc).toBeGreaterThan(0);
    const view = tossView(HOME, bodiesOf(world), wide);
    expect(tossLaunches(HOME, view).some(h => distance(h.from, tossed.inFlight!.from) < 1e-6)).toBe(true);
  });

  it.each([
    { size: 'today', at: 0, path: 'roll and toss' },
    { size: 'today', at: 80, path: 'roll and toss' },
    { size: 'wider', at: 0, path: 'roll and toss' },
    { size: 'wider', at: 80, path: 'toss from the hand' },
  ] as const)('the fetcher follows the $path at tick $at in the $size room, even after watching another toy', ({ size, at, path }) => {
    const ctx = fakeContext(DOG_PACKS, { features: { 'home.room': size } });
    const base = createWorld(ctx, { seed: 3, roster: DOG_PACKS.map((pack) => pack.id) });
    const dogs = Object.fromEntries(base.order.map((id) => [id, { ...base.dogs[id], ...shortRoll[id] }]));
    const rope = { pos: toyAt, heldBy: null, inFlight: null };
    const camera = at ? { ...wide, aspect: 390 / 844 } : wide;
    const toss: Intent = { kind: 'toss-toy', toy: 'rope', to: { x: 0, z: -0.3 }, camera };
    let before: World = { ...base, dogs, toys: { rope } };
    if (at) {
      before = stepWorld(before, [{ kind: 'toss-toy', toy: 'ball', to: { x: -0.55, z: 0.25 }, camera }], ctx);
      while (before.tick < at) before = stepWorld(before, [], ctx);
    }
    let w = stepWorld(before, [toss], ctx);
    // The first fetch in the wider room leaves the rope wholly out of sight behind the fetcher.
    const direct = path === 'toss from the hand';
    const bodies = DOG_PACKS.map((p) => tossBody(p, before.dogs[p.id] as SimDog, ctx.layout));
    const view = tossView(ctx.layout, bodies, camera);
    expect(before.toys.rope?.pos).toEqual(toyAt);
    expect(coveredByDog(toyAt, view.fit, view.aspect, bodies, TOY_SIZE_M.rope)).toBe(direct);
    const flight = direct ? w.toys.rope?.inFlight : w.toys.rope?.then;
    if (direct) {
      expect(w.toys.rope?.then).toBeNull();
      expect(tossLaunches(ctx.layout, view).map((hand) => hand.from)).toContainEqual(flight?.from);
      expect(flight?.arc).toBeGreaterThan(0);
    }
    const fetcher = w.order.find((id) => {
      const r = (w.dogs[id] as SimDog).mind.routine;
      return r.kind === 'toy' && r.toy === 'rope' && r.stage === 'chase';
    });
    expect(flight).toBeTruthy();
    expect(fetcher).toBeDefined();
    if (at) expect((before.dogs[fetcher!] as SimDog).mind.tossWatch?.toy).toBe('ball');
    const landing = flight!.startedAt + flight!.duration;
    let rolling = 0;
    let flying = 0;
    for (; w.t < landing; w = stepWorld(w, [], ctx)) {
      if (w.t < flight!.startedAt) rolling++;
      else flying++;
      expect(w.dogs[fetcher!].lookAt, `tick ${w.tick}`).toEqual({ toy: 'rope' });
    }
    if (direct) expect(rolling).toBe(0);
    else expect(rolling).toBeGreaterThan(0);
    expect(flying).toBeGreaterThan(0);
    expect((w.dogs[fetcher!] as SimDog).mind.glance).toBeNull();
  });

  it('neither a hop from where it lies nor a roll back to the hand clear, it rolls a short way aside and hops from there', () => {
    // A dog stands by the toy between it and the player's hand: no hop from where it lies is clear of it on
    // screen, and no roll back to the hand either. Such a tap used to be declined.
    const { world } = room(shortRoll, { rope: { pos: toyAt, heldBy: null, inFlight: null } });
    const bodies = bodiesOf(world);
    const view = tossView(HOME, bodies, wide);
    const path = tossPath({ x: 0, z: -0.3 }, radius, HOME, bodies, { camera: wide, lying: toyAt, toy: 'rope', toys: [] });
    expect(path).not.toBeNull();
    // Not from the hand below the view: a short roll aside from where it lay, then a hop from there.
    const hands = tossLaunches(HOME, view);
    expect(path!.back?.from).toEqual(toyAt);
    expect(hands.some((h) => distance(h.from, path!.from) < 1e-9)).toBe(false);
    expect(distance(path!.back!.from, path!.back!.to)).toBeLessThanOrEqual(0.52);
  });
});

describe('every toss lands where a dog can stand to pick it up', () => {
  it('in busy play, clear of the furniture, the room\'s edge and every other toy lying out', () => {
    // Round 3: a ball landed between two other toys at the floor's front edge; no side of it was clear
    // to stand at, and the dog sent after it stood and gave up.
    const ctx = fakeContext(DOG_PACKS);
    const roster = DOG_PACKS.map((p) => p.id);
    let landed = 0;
    for (let seed = 1; seed <= 4; seed++) {
      let w = createWorld(ctx, { seed, roster });
      let s = seed * 4093;
      const draw = (): number => {
        const [u, n] = nextRandom(s);
        s = n;
        return u;
      };
      for (let step = 0; step < 60 * 60; step++) {
        const intents: Intent[] = draw() < 0.012
          ? [{ kind: 'toss-toy', toy: TOY_IDS[Math.floor(draw() * TOY_IDS.length)] as ToyId, to: { x: draw() * 2.2 - 1.1, z: draw() * 1.6 - 1.1 }, camera: wide }]
          : [];
        const next = stepWorld(w, intents, ctx);
        for (const toy of TOY_IDS) {
          const t = next.toys[toy];
          const leg = t?.then ?? t?.inFlight;
          if (!t?.sight || !leg || t.sight === w.toys[toy]?.sight) continue;
          // A toss just planned (not a nudge; after any roll back to the hand first): where it will land,
          // against the toys lying out as it was planned.
          landed++;
          expect(pickupRoom(leg.to, radius, HOME, lyingToys(w.toys, toy)), `seed ${seed}, t ${next.t.toFixed(2)}, ${toy}`).toBe(true);
        }
        w = next;
      }
    }
    expect(landed).toBeGreaterThan(60);
  }, 60_000);
});

describe('where a dog can stand to pick a toy up', () => {
  /**
   * Checked here on its own terms, not by pickupRoom itself (the review found the busy-play check used the
   * rule as its own measure): some side of the spot, a grip's reach away, where a dog's chest (a disc half its
   * radius across) stands on free floor clear of every toy lying out.
   */
  const standable = (spot: Vec2, toys: readonly { pos: Vec2; reach: number }[], layout: HomeLayout): boolean => {
    for (let k = 0; k < 72; k++) {
      const a = (k / 72) * 2 * Math.PI, reach = radius * 1.1;
      const at = { x: spot.x + Math.sin(a) * reach, z: spot.z + Math.cos(a) * reach };
      if (!isFree(at, radius, layout)) continue;
      if (toys.every((t) => distance(at, t.pos) > radius * 0.5 + t.reach + 0.02)) return true;
    }
    return false;
  };

  it.each(['today', 'wider'] as const)('keeps a landing by the bed clear for pickup in the %s room', (size) => {
    const { layout } = fakeContext(DOG_PACKS, { features: { 'home.room': size } });
    // Keep the same space by the bed as it moves with the wall. Three toys round it, the small one nearest.
    const spot = { x: size === 'today' ? 0.4 : 0.7, z: -0.6 };
    const around = (['rope', 'macaron', 'purple-chicken'] as const).map((toy, i) => {
      const a = (i / 3) * 2 * Math.PI, d = toy === 'macaron' ? 0.12 : 0.2;
      return { toy, pos: { x: spot.x + Math.sin(a) * d, z: spot.z + Math.cos(a) * d }, reach: TOY_SIZE_M[toy] };
    });
    const toys = Object.fromEntries(around.map((t) => [t.toy, { pos: t.pos, heldBy: null, inFlight: null }])) as World['toys'];
    // (The scene as meant: the spot itself is clear to land on, and no dog could stand to pick a toy up there.)
    for (const t of around) expect(distance(spot, t.pos)).toBeGreaterThan(TOY_SIZE_M.ball + t.reach + 0.03);
    expect(standable(spot, around, layout)).toBe(false);
    expect(pickupRoom(spot, radius, layout, lyingToys(toys, 'ball'))).toBe(false);
    // With one of them gone, there is a side again, and the rule says so too.
    const two = around.filter((t) => t.toy !== 'rope');
    expect(standable(spot, two, layout)).toBe(true);
    expect(pickupRoom(spot, radius, layout, lyingToys(Object.fromEntries(two.map((t) => [t.toy, { pos: t.pos, heldBy: null, inFlight: null }])) as World['toys'], 'ball'))).toBe(true);
  });
});
