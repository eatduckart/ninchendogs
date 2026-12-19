import { describe, expect, it } from 'vitest';
import { DOG_PACKS } from '../dogs/registry';
import type { DogPack } from '../dogs/types';
import { TOY_IDS, type ToyId } from '../game/ids';
import { blendFit, fitFarFraming, fitNearFraming, followFraming, projectToScreen, type CameraFit } from '../scenes/home/camera';
import { HOME, perchHeightAt, ROOM_HALF_WIDTH } from '../scenes/home/layout';
import { footprint, spine } from './footprint';
import { distance } from './math';
import { nextRandom } from './rng';
import type { SimDog } from './state';
import { fakeContext } from './testing';
import { arcFloorPoint, arcLift, flightShare } from './tossArc';
import { coveredByDog, EAR_M, hiddenBehindDog, REAR_SHARE, rearsUp, STAND_SHARE, tossBody, tossView, TOY_SIZE_M, VIEW_ASPECT, type TossBody } from './tossPath';
import { FETCH_SIGHT_U } from './toyBodies';
import type { Intent, TossCamera, ToyFlight, Vec2, World } from './types';
import { createWorld, stepWorld } from './world';

/**
 * A toss as the player sees it, in the camera it was thrown in (the camera holds still while a toss
 * is in the air, homeScene): the toy is never drawn over a dog or behind one, and is always seen
 * against the floor, never the back wall, the window or a side wall. The toss audit found a toy drawn
 * across a dog's legs, chest and face in nine of twelve recorded tosses, and arcs climbing into the
 * window. Each dog here is its outline on screen worked out afresh (the upright prism over its
 * footprint, its ears and fur round it, up to the top of its head), and each toy a disc its own size.
 */
type Pt = { readonly x: number; readonly y: number };

function hull(points: Pt[]): Pt[] {
  const p = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const cross = (o: Pt, a: Pt, b: Pt): number => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower: Pt[] = [], upper: Pt[] = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2]!, lower[lower.length - 1]!, q) <= 0) lower.pop();
    lower.push(q);
  }
  for (const q of [...p].reverse()) {
    while (upper.length >= 2 && cross(upper[upper.length - 2]!, upper[upper.length - 1]!, q) <= 0) upper.pop();
    upper.push(q);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

/** How far a disc lies outside a convex outline (negative: they overlap), in screen heights. */
function gap(poly: readonly Pt[], c: Pt, r: number): number {
  let inside = true, best = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!, b = poly[(i + 1) % poly.length]!;
    const ex = b.x - a.x, ey = b.y - a.y;
    const t = Math.max(0, Math.min(1, ((c.x - a.x) * ex + (c.y - a.y) * ey) / (ex * ex + ey * ey || 1)));
    best = Math.min(best, Math.hypot(a.x + ex * t - c.x, a.y + ey * t - c.y));
    if (ex * (c.y - a.y) - ey * (c.x - a.x) < 0) inside = false;
  }
  return (inside ? -best : best) - r;
}

/** A dog's outline on screen: the prism over its footprint, widened by its ears and fur, from its feet to the top of its head (up on its hind legs in a greeting, REAR_SHARE). */
function outline(fit: CameraFit, aspect: number, pack: DogPack, dog: SimDog): Pt[] {
  const fp = footprint(pack, dog.holding !== null);
  const [a, b] = spine(dog.pos, dog.heading, fp);
  const ground = perchHeightAt(HOME, dog.pos), top = ground + (dog.action === 'greet' ? REAR_SHARE : STAND_SHARE) * pack.model.heightM;
  const r = fp.halfWidth + EAR_M;
  const pts: Pt[] = [];
  for (const c of [a, b]) {
    for (let k = 0; k < 12; k++) {
      const ang = (k / 12) * Math.PI * 2;
      for (const y of [ground, top]) {
        const s = projectToScreen(fit, aspect, { x: c.x + Math.cos(ang) * r, y, z: c.z + Math.sin(ang) * r });
        pts.push({ x: s.x * aspect, y: s.y });
      }
    }
  }
  return hull(pts);
}

/** Where a toy (reaching `reach`) is on screen along `f`, as a disc, `u` of the way. */
function disc(fit: CameraFit, aspect: number, f: Pick<ToyFlight, 'from' | 'to' | 'height' | 'arc'>, u: number, reach: number): { c: Pt; r: number; y: number; at: Vec2 } {
  const at = arcFloorPoint(f, u), y = perchHeightAt(HOME, f.to) + arcLift(f, u);
  const s = projectToScreen(fit, aspect, { x: at.x, y, z: at.z });
  return { c: { x: s.x * aspect, y: s.y }, r: reach / (s.depth * Math.tan(fit.fov / 2)) / 2, y, at };
}

/** Whether the line of sight from `eye` through a point meets the floor inside the room (the point is seen against the floor). */
function againstFloor(eye: { x: number; y: number; z: number }, p: { x: number; y: number; z: number }): boolean {
  if (eye.y - p.y <= 1e-6) return false;
  const t = eye.y / (eye.y - p.y);
  const x = eye.x + (p.x - eye.x) * t, z = eye.z + (p.z - eye.z) * t;
  return z >= HOME.wallZ && Math.abs(x) <= ROOM_HALF_WIDTH;
}

const seeded = (seed: number): (() => number) => {
  let s = seed >>> 0 || 1;
  return () => {
    const [u, next] = nextRandom(s);
    s = next;
    return u;
  };
};

/** A pixel of the phone's screen, in screen heights (the toss audit's recordings were 1704 pixels tall). */
const PIXEL = 1 / 1704;

const packOf = (id: string): DogPack => DOG_PACKS.find((p) => p.id === id) as DogPack;
const near = fitNearFraming(VIEW_ASPECT, HOME), far = fitFarFraming(VIEW_ASPECT, HOME);

/** The camera the shell sends with a toss: the follow camera at its far framing, or framing the dogs as they stand. */
function cameraFor(mode: 'far' | 'follow', w: World): TossCamera {
  if (mode === 'far') return { aspect: VIEW_ASPECT, zoom: 1, pan: 0, goal: null };
  const subjects = w.order.map((id) => {
    const d = w.dogs[id] as SimDog;
    return { x: d.pos.x, z: d.pos.z, y: perchHeightAt(HOME, d.pos), height: packOf(id).model.heightM };
  });
  const f = followFraming(near, far, VIEW_ASPECT, HOME, subjects);
  return { aspect: VIEW_ASPECT, zoom: f.zoom, pan: f.pan, lift: f.lift, goal: null };
}

/** Busy toss play with the shell's camera at each toss: every toss that leaves, with the dogs and the camera as it left. */
function tossesIn(mode: 'far' | 'follow', seeds: number): Array<{ readonly flights: ToyFlight[]; readonly toy: ToyId; readonly before: World; readonly fit: CameraFit; readonly from: 'hand' | 'lying'; readonly lay: Vec2 | null }> {
  const ctx = fakeContext(DOG_PACKS);
  const roster = DOG_PACKS.map((p) => p.id);
  const out: Array<{ flights: ToyFlight[]; toy: ToyId; before: World; fit: CameraFit; from: 'hand' | 'lying'; lay: Vec2 | null }> = [];
  for (let seed = 1; seed <= seeds; seed++) {
    let w = createWorld(ctx, { seed, roster });
    const draw = seeded(seed * 4441);
    /** The camera each toss still waiting to go (asked) was thrown in. */
    const asked = new Map<ToyId, CameraFit>();
    for (let step = 0; step < 60 * 60; step++) {
      const u = draw();
      let intents: Intent[] = [];
      let fit: CameraFit | null = null;
      if (u < 0.009) {
        const toy = TOY_IDS[Math.floor(draw() * TOY_IDS.length)] as ToyId;
        const camera = cameraFor(mode, w);
        fit = blendFit(near, far, camera.zoom, camera.pan, camera.lift);
        intents = [{ kind: 'toss-toy', toy, to: { x: draw() * 1.6 - 0.8, z: draw() * 1.0 - 0.9 }, camera }];
      } else if (u < 0.012) intents = [{ kind: 'call', dog: roster[Math.floor(draw() * roster.length)] as string }];
      const next = stepWorld(w, intents, ctx);
      for (const toy of TOY_IDS) {
        const t = next.toys[toy], was = w.toys[toy];
        if (t?.asked && !was?.asked && fit) asked.set(toy, fit);
        const f = t?.inFlight;
        if (!t || !f || !t.sight || f.startedAt !== next.t) continue;
        const thrown = intents[0]?.kind === 'toss-toy' && intents[0].toy === toy ? fit : asked.get(toy) ?? null;
        asked.delete(toy);
        if (!thrown) continue;
        const lay = was && !was.heldBy ? (was.inFlight ? (was.then ?? was.inFlight).to : was.pos) : null;
        const from = lay && lay.x === f.from.x && lay.z === f.from.z ? 'lying' : 'hand';
        out.push({ flights: t.then ? [f, t.then] : [f], toy, before: w, fit: thrown, from, lay });
      }
      w = next;
    }
  }
  return out;
}

/**
 * Busy toss play again, with every step of every toss judged afresh against the dogs where they are at
 * that step (in the camera the toss was thrown in, which holds still while it flies): the nearest the
 * toy comes on screen to a dog that is not fetching it, at any point of its way, and to the dog fetching
 * it, until it is nearly down (FETCH_SIGHT_U: then it may close in to pick it up).
 */
function asTheDogsMove(mode: 'far' | 'follow', seeds: number): { readonly others: number; readonly fetcher: number; readonly steps: number; readonly tosses: number } {
  const ctx = fakeContext(DOG_PACKS);
  const roster = DOG_PACKS.map((p) => p.id);
  let others = Infinity, fetcher = Infinity, steps = 0, tosses = 0;
  for (let seed = 1; seed <= seeds; seed++) {
    let w = createWorld(ctx, { seed, roster });
    const draw = seeded(seed * 4441);
    /** The camera each toss waiting to go was thrown in, and each toss in the air with its camera. */
    const asked = new Map<ToyId, CameraFit>();
    const flying = new Map<ToyId, { readonly flight: ToyFlight; readonly fit: CameraFit; readonly fetchers: Set<string> }>();
    for (let step = 0; step < 60 * 60; step++) {
      const u = draw();
      let intents: Intent[] = [];
      let fit: CameraFit | null = null;
      if (u < 0.009) {
        const toy = TOY_IDS[Math.floor(draw() * TOY_IDS.length)] as ToyId;
        const camera = cameraFor(mode, w);
        fit = blendFit(near, far, camera.zoom, camera.pan, camera.lift);
        intents = [{ kind: 'toss-toy', toy, to: { x: draw() * 1.6 - 0.8, z: draw() * 1.0 - 0.9 }, camera }];
      } else if (u < 0.012) intents = [{ kind: 'call', dog: roster[Math.floor(draw() * roster.length)] as string }];
      const next = stepWorld(w, intents, ctx);
      for (const toy of TOY_IDS) {
        const t = next.toys[toy], was = w.toys[toy];
        if (t?.asked && !was?.asked && fit) asked.set(toy, fit);
        const f = t?.inFlight;
        if (t && f && t.sight && f.startedAt === next.t) {
          const thrown = intents[0]?.kind === 'toss-toy' && intents[0].toy === toy ? fit : asked.get(toy) ?? null;
          asked.delete(toy);
          if (thrown) {
            tosses++;
            flying.set(toy, { flight: t.then ?? f, fit: thrown, fetchers: new Set() });
          }
        }
        const live = flying.get(toy);
        if (!live) continue;
        // Its toss (after any roll back to the hand) in the air now: judged against every dog as it is now.
        if (!t || (t.inFlight !== live.flight && t.then !== live.flight)) {
          flying.delete(toy);
          continue;
        }
        if (t.inFlight !== live.flight) continue;
        const share = flightShare(live.flight, next.t);
        const d = disc(live.fit, VIEW_ASPECT, live.flight, share, TOY_SIZE_M[toy] + 0.01);
        if (d.c.y - d.r >= 1) continue;
        steps++;
        for (const id of roster) {
          const dog = next.dogs[id] as SimDog;
          const r = dog.mind.routine;
          // (A dog that went after it this flight and was sent after another toy as it came down is still where it closed in.)
          if (r.kind === 'toy' && r.toy === toy) live.fetchers.add(id);
          const after = live.fetchers.has(id);
          if (after && share >= FETCH_SIGHT_U) continue;
          const g = gap(outline(live.fit, VIEW_ASPECT, packOf(id), dog), d.c, d.r);
          if (after) fetcher = Math.min(fetcher, g);
          else others = Math.min(others, g);
          expect(g, `${mode}, seed ${seed}, t ${next.t.toFixed(2)}: ${toy} ${(share * 100).toFixed(0)}% of its way, over ${after ? 'the dog fetching it' : id}`).toBeGreaterThanOrEqual(0);
        }
      }
      w = next;
    }
  }
  return { others, fetcher, steps, tosses };
}

for (const mode of ['far', 'follow'] as const) {
  describe(`a toss as the player sees it (${mode} framing)`, () => {
    const tosses = tossesIn(mode, 6);

    it('is never drawn over or behind a dog that moves while it flies: the dog fetching it closes in only as it comes down', () => {
      // The review of the toss fixes: judged only against the dogs as they stood when it left, 2 to 5 in
      // every hundred tosses in busy play were still drawn over a dog that moved under them on screen
      // (1.5 to 5.5% of the screen's height deep), the dog fetching a toy among them.
      const seen = asTheDogsMove(mode, 6);
      expect(seen.tosses).toBeGreaterThan(80);
      expect(seen.steps).toBeGreaterThan(3000);
      console.info(`${mode}: ${seen.tosses} tosses judged step by step as the dogs moved; nearest on screen to a dog not fetching it ${(seen.others * 100).toFixed(2)}%, to the dog fetching it before it came down ${(seen.fetcher * 100).toFixed(2)}% of the screen height`);
    }, 120_000);

    it('is never drawn over or behind a dog, from where it leaves to where it lands, as the dogs stood when it left', () => {
      let samples = 0, least = Infinity;
      for (const { flights, toy, before, fit } of tosses) {
        const dogs = before.order.map((id) => outline(fit, VIEW_ASPECT, packOf(id), before.dogs[id] as SimDog));
        for (const f of flights) {
          // (The roll back toward the hand starts beside the dog it lay by, and only ever moves off it.)
          if (f !== flights[flights.length - 1]) continue;
          for (let i = 0; i <= 120; i++) {
            const d = disc(fit, VIEW_ASPECT, f, i / 120, TOY_SIZE_M[toy] + 0.01);
            if (d.c.y - d.r >= 1) continue;
            samples++;
            for (const o of dogs) {
              const g = gap(o, d.c, d.r);
              least = Math.min(least, g);
              expect(g, `${toy} at ${before.t.toFixed(2)}, ${i}/120`).toBeGreaterThanOrEqual(0);
            }
          }
        }
      }
      expect(tosses.length).toBeGreaterThan(80);
      expect(samples).toBeGreaterThan(4000);
      console.info(`${mode}: ${tosses.length} tosses; the nearest a toy came to a dog's outline on screen: ${(least * 100).toFixed(2)}% of the screen height`);
    });

    it('is always seen against the floor, never the back wall, the window or a side wall', () => {
      for (const { flights, toy, before, fit } of tosses) {
        const eye = fit.position, r = TOY_SIZE_M[toy];
        for (const f of flights) {
          for (let i = 0; i <= 120; i++) {
            const d = disc(fit, VIEW_ASPECT, f, i / 120, r);
            for (const p of [{ x: d.at.x, y: d.y + r, z: d.at.z }, { x: d.at.x - r, y: d.y, z: d.at.z }, { x: d.at.x + r, y: d.y, z: d.at.z }]) {
              expect(againstFloor(eye, p), `${toy} at ${before.t.toFixed(2)}, ${i}/120`).toBe(true);
            }
          }
        }
      }
    });

    it('never moves in view from where it lies hidden behind a dog; never hops from beside one on screen, only rolls back off it', () => {
      let hops = 0, backs = 0;
      for (const { flights, toy, before, fit, from, lay } of tosses) {
        if (from !== 'lying' || !lay) continue;
        const first = flights[0] as ToyFlight;
        const bodies: TossBody[] = before.order.map((id) => tossBody(packOf(id), before.dogs[id] as SimDog, HOME, rearsUp(before.dogs[id] as SimDog)));
        // Wholly hidden behind a dog, it goes from the hand instead (unseen where it lay). Any of it in view,
        // it moves from where it lies (the round 3 audit saw a toy lying in plain view by the basket vanish).
        expect(coveredByDog(lay, fit, VIEW_ASPECT, bodies, TOY_SIZE_M[toy], perchHeightAt(HOME, lay)), `${toy} at ${before.t.toFixed(2)}`).toBe(false);
        const outlines = before.order.map((id) => outline(fit, VIEW_ASPECT, packOf(id), before.dogs[id] as SimDog));
        if (flights.length === 1) {
          // A hop from where it lies: from a spot clear of every dog on screen.
          hops++;
          const d = disc(fit, VIEW_ASPECT, first, 0, TOY_SIZE_M[toy] + 0.01);
          for (const o of outlines) expect(gap(o, d.c, d.r), `${toy} at ${before.t.toFixed(2)}`).toBeGreaterThanOrEqual(0);
          continue;
        }
        // Rolled back to the hand first (it lay beside a dog): on screen it only ever moves off that dog, never into one.
        backs++;
        for (const o of outlines) {
          let last = Infinity;
          for (let i = 0; i <= 120; i++) {
            const d = disc(fit, VIEW_ASPECT, first, i / 120, TOY_SIZE_M[toy] + 0.01);
            if (d.c.y - d.r >= 1) break;
            const g = gap(o, d.c, d.r);
            // (Leaving at a slant, it may graze a hair deeper between the planner's own samples: up to a pixel,
            // and 2026-12-18, in the tuned far framing, once a thirtieth of a pixel past that; two pixels allowed.)
            if (g < 0) expect(g, `${toy} at ${before.t.toFixed(2)}, ${i}/120`).toBeGreaterThanOrEqual(i === 0 ? -Infinity : last - 2 * PIXEL);
            last = g;
          }
        }
      }
      expect(hops).toBeGreaterThan(5);
      console.info(`${mode}: ${hops} hops from where a toy lay, ${backs} rolled back to the hand first`);
    });
  });
}

describe('a toy lying where a dog hides it', () => {
  it('is tossed from the player\'s hand, never seen to come out from behind the dog', () => {
    const ctx = fakeContext(DOG_PACKS);
    const roster = DOG_PACKS.map((p) => p.id);
    const [first, second] = DOG_PACKS as unknown as [DogPack, DogPack];
    let w = createWorld(ctx, { seed: 9, roster });
    const camera: TossCamera = { aspect: VIEW_ASPECT, zoom: 1, pan: 0, goal: null };
    const fit = blendFit(near, far, 1, 0);
    // A dog standing side-on in the middle of the room, the ball lying just behind it as the camera sees it.
    const put = (id: string, pos: Vec2, heading: number): void => {
      const d = w.dogs[id] as SimDog;
      w = { ...w, dogs: { ...w.dogs, [id]: { ...d, pos, heading, mind: { ...d.mind, routine: { kind: 'idle', until: 100 } } } } };
    };
    put(first.id, { x: 0, z: -0.1 }, Math.PI / 2);
    put(second.id, { x: 1.0, z: 0.5 }, 0);
    const behind: Vec2 = { x: 0.02, z: -0.42 };
    const bodies = w.order.map((id) => tossBody(packOf(id), w.dogs[id] as SimDog, HOME));
    expect(hiddenBehindDog(behind, fit, VIEW_ASPECT, bodies)).toBe(true);
    expect(coveredByDog(behind, fit, VIEW_ASPECT, bodies, TOY_SIZE_M.ball)).toBe(true);
    w = { ...w, toys: { ball: { pos: behind, heldBy: null, inFlight: null } } };
    const next = stepWorld(w, [{ kind: 'toss-toy', toy: 'ball', to: { x: -0.6, z: -0.5 }, camera }], ctx);
    const f = next.toys.ball?.then ?? next.toys.ball?.inFlight;
    expect(f).toBeTruthy();
    if (!f) return;
    // From the hand, well away from where it lay; and it never moves from there in view.
    expect(distance(f.from, behind)).toBeGreaterThan(1);
    expect(next.toys.ball?.then).toBeFalsy();
    expect(tossView(HOME, bodies, camera).fit).toEqual(fit);
  });
});
