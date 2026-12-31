import { describe, expect, it } from 'vitest';
import { DOG_PACKS } from '../../dogs/registry';
import { TOY_IDS, type ToyId } from '../../game/ids';
import { nextRandom } from '../../sim/rng';
import { fakeContext } from '../../sim/testing';
import { arcFloorPoint, arcLift, flightShare } from '../../sim/tossArc';
import { discGap, dogOutline, onScreen, rearsUp, tossBody, tossView, TOY_SIZE_M, usableCamera } from '../../sim/tossPath';
import type { SimDog } from '../../sim/state';
import type { Intent, TossCamera, Vec2, World } from '../../sim/types';
import { createWorld, stepWorld } from '../../sim/world';
import { tossFrame } from '../../engine/tossFrame';
import { floorAim } from '../../shell/toyAim';
import { createTossQueue } from '../../shell/tossQueue';
import { blendFit, createCameraDirector, fitFarFraming, fitNearFraming, FOLLOW, projectToScreen, tossCameraOf, type CameraFit, type FramingSubject } from './camera';
import { HOME, perchHeightAt } from './layout';

/**
 * Gate G2 'home.tossView', the owner's words of 2026-12-31: no zoomed-out view for a toss, and no
 * delay when a toy is dragged and thrown. The camera keeps the follow view while a toy is chosen or
 * dragged, rests once a toss is asked for, and holds while the toy flies, giving way only to keep a
 * dog that reaches the edge in the picture. These runs play the Toy
 * button, and drags let go all over the picture, through the shell's own toss queue
 * (shell/tossQueue.ts) and the game view's toss flags (engine/tossFrame.ts), every 6 s on a 390x844
 * phone. (Until then the camera eased out to the whole floor for each toss, 'widen' of 2026-12-19.)
 */
const ASPECT = 390 / 844;
const EVERY = 6 * 60;
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const SECONDS = 120;

const seeded = (seed: number): (() => number) => {
  let s = seed >>> 0 || 1;
  return () => {
    const [u, next] = nextRandom(s);
    s = next;
    return u;
  };
};

/** The shell's target for the button: a spot on the open floor in front of the player. */
function tossTarget(draw: () => number): Vec2 {
  const { floor } = HOME;
  return { x: floor.minX * 0.6 + (floor.maxX - floor.minX) * 0.6 * draw(), z: floor.minZ * 0.5 + (0.3 - floor.minZ * 0.5) * draw() };
}

/** Whether any of a dog's box (feet to just over its head, half a body out each side) is past the edges of `safe` (the screen's own, absent). */
function partlyOff(fit: CameraFit, s: FramingSubject, safe = { left: 0, right: 1, top: 0, bottom: 1 }): boolean {
  const reach = Math.max(0.5 * s.height, s.radius ?? 0);
  for (const x of [s.x - reach, s.x + reach]) {
    for (const z of [s.z - reach, s.z + reach]) {
      for (const y of [s.y, s.y + 1.15 * s.height]) {
        const p = projectToScreen(fit, ASPECT, { x, y, z });
        if (p.depth <= 0.1 || p.x < safe.left || p.x > safe.right || p.y < safe.top || p.y > safe.bottom) return true;
      }
    }
  }
  return false;
}

const apart = (a: CameraFit, b: CameraFit): number =>
  Math.hypot(a.position.x - b.position.x, a.position.y - b.position.y, a.position.z - b.position.z);

interface Played {
  asked: number;
  went: number;
  noRoom: number;
  /** Asked for with the toy at rest, and handed over in that very frame. */
  atOnce: number;
  atRest: number;
  /** Seconds a dog was partly past a screen edge while a toss rested or held the view. */
  offWhileTossing: number;
  /** Flights during which a dog reached the edge of the picture, so the view gave way. */
  gaveWay: number;
  /** With no dog at the edge: the farthest the drawn view was from where the toss said the camera would rest, as its toy landed (m). */
  offRest: number;
  /** With no dog at the edge: frames the drawn view differed from the one the toy in the air was judged in. */
  viewMoved: number;
  /** The deepest a flying toy was drawn into a dog's outline (CSS px; the outline is a little larger than the dog). */
  overDog: number;
  /** Flying toys that showed whole and then went past an edge of the picture. */
  cut: number;
  /** Toys that came to rest with no part of them in the picture. */
  outOfSight: number;
  longestWaitS: number;
  /** The largest change of speed (m/s, each second) of the zoom, slide or rise as a hold began: with every dog inside, and with one at the edge. */
  holdJolt: number;
  edgeJolt: number;
  /** Frames the camera was asked to ease out for a toss. */
  widened: number;
}

function play(how: 'button' | 'drag'): Played {
  const ctx = fakeContext(DOG_PACKS, { features: { 'play.dragToss': 'drag' } });
  const roster = DOG_PACKS.map((p) => p.id);
  const heightOf = new Map(DOG_PACKS.map((p) => [p.id, p.model.heightM]));
  const radiusOf = new Map(DOG_PACKS.map((p) => [p.id, p.radius]));
  const near = fitNearFraming(ASPECT, HOME), far = fitFarFraming(ASPECT, HOME);
  const out: Played = {
    asked: 0, went: 0, noRoom: 0, atOnce: 0, atRest: 0, offWhileTossing: 0, gaveWay: 0, offRest: 0, viewMoved: 0, overDog: 0, cut: 0,
    outOfSight: 0, longestWaitS: 0, holdJolt: 0, edgeJolt: 0, widened: 0,
  };
  for (const seed of SEEDS) {
    let w: World = createWorld(ctx, { seed, roster });
    const draw = seeded(seed * 7919);
    const director = createCameraDirector();
    const queue = createTossQueue<{ toy: ToyId; to: Vec2; aim?: Vec2; since: number }>();
    let intents: Intent[] = w.order.map((dog) => ({ kind: 'call', dog }));
    /** Each toss sent and not yet answered: the view it is judged in, and its toy's last sight line. */
    const open = new Map<ToyId, { camera: TossCamera; until: number | null }>();
    /** The view each toy in the air was judged in, and where the camera was to rest. */
    const judged = new Map<ToyId, { at: CameraFit; rest: CameraFit; whole?: boolean; cut?: boolean }>();
    /** Since this hold began, a dog reached the follow's safe edge. */
    let atEdge = false;
    let drag: { toy: ToyId; until: number; x: number; y: number } | null = null;
    let held = false;
    let last = director.framing;
    let lastV = { zoom: 0, pan: 0, lift: 0 };
    for (let step = 1; step <= SECONDS * 60; step++) {
      const t = step / 60;
      const ms = t * 1000;
      if (how === 'button' && step % EVERY === 0) {
        const free = TOY_IDS.filter((toy) => w.toys[toy] && !w.toys[toy]?.heldBy);
        const toy = free[Math.floor(draw() * free.length)];
        if (toy) {
          out.asked++;
          queue.ask({ toy, to: tossTarget(draw), since: t }, ms);
        }
      } else if (how === 'drag') {
        if (step % EVERY === 0) {
          // A toy lying in the picture, held for a tenth of a second to just over a second.
          const view = tossView(HOME, [], tossCameraOf(director, ASPECT));
          const loose = TOY_IDS.filter((id) => {
            const toy = w.toys[id];
            return toy && !toy.heldBy && !toy.inFlight && !toy.then && !toy.asked && !queue.pending(id) && perchHeightAt(HOME, toy.pos) === 0 && onScreen(toy.pos, view);
          });
          const toy = loose[Math.floor(draw() * loose.length)];
          if (toy) drag = { toy, until: step + 6 + Math.floor(draw() * 60), x: 390 * draw(), y: 844 * (0.15 + 0.7 * draw()) };
        }
        if (drag && w.toys[drag.toy]?.heldBy) drag = null;
        if (drag && step >= drag.until) {
          const aim = floorAim(HOME, tossCameraOf(director, ASPECT), { left: 0, top: 0, width: 390, height: 844 }, drag.x, drag.y)!;
          out.asked++;
          if (!w.toys[drag.toy]?.inFlight) out.atRest++;
          queue.ask({ toy: drag.toy, to: aim, aim, since: t }, ms);
          drag = null;
        }
      }
      // The shell's frame: tosses on their way are handed over, then the sim steps.
      for (const { since, ...toss } of queue.due(ms, director.resting, w.toys, () => usableCamera(tossCameraOf(director, ASPECT)))) {
        out.longestWaitS = Math.max(out.longestWaitS, t - since);
        if (toss.aim && t === since) out.atOnce++;
        const camera = tossCameraOf(director, ASPECT);
        intents.push({ kind: 'toss-toy', ...toss, camera });
        open.set(toss.toy, { camera, until: w.toys[toss.toy]?.sight?.until ?? null });
      }
      w = stepWorld(w, intents, ctx);
      intents = [];
      queue.stepped();
      for (const e of w.events) {
        if (e.kind === 'no-room' && open.delete(e.toy)) out.noRoom++;
        if (e.kind === 'pickup') queue.pickedUp(e.toy);
      }
      for (const [toy, { camera, until }] of [...open]) {
        const sight = w.toys[toy]?.sight;
        if (sight && sight.until !== until) {
          out.went++;
          const { goal, ...now } = camera;
          judged.set(toy, { at: tossView(HOME, [], camera).fit, rest: tossView(HOME, [], { ...now, ...goal, goal: null }).fit });
          open.delete(toy);
        }
      }
      const subjects = w.order.map((id) => {
        const dog = w.dogs[id]!;
        return { x: dog.pos.x, z: dog.pos.z, y: perchHeightAt(HOME, dog.pos), height: heightOf.get(id) ?? 0.5, radius: radiusOf.get(id) };
      });
      // The game view: the toss flags from the world and the shell's ask.
      const flags = tossFrame(w, queue.cameraAsk());
      if (flags.widen) out.widened++;
      const { zoom, pan, lift } = director.framing;
      const drawn = tossView(HOME, [], { aspect: ASPECT, zoom, pan, lift, goal: null }).fit;
      const lastEdge = atEdge;
      if (!flags.hold) atEdge = false;
      else if (subjects.some((s) => partlyOff(drawn, s, FOLLOW.safe))) atEdge = true;
      const fit = director.step({ aspect: ASPECT, layout: HOME, subjects, dt: 1 / 60, reducedMotion: false, ...flags });
      const now = director.framing;
      const a = blendFit(near, far, last.zoom).position, b = blendFit(near, far, now.zoom).position;
      const v = { zoom: Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) * 60 * Math.sign(now.zoom - last.zoom), pan: (now.pan - last.pan) * 60, lift: (now.lift - last.lift) * 60 };
      if (flags.hold && !held) {
        const jolt = Math.max(Math.abs(v.zoom - lastV.zoom), Math.abs(v.pan - lastV.pan), Math.abs(v.lift - lastV.lift)) * 60;
        if (atEdge) out.edgeJolt = Math.max(out.edgeJolt, jolt);
        else out.holdJolt = Math.max(out.holdJolt, jolt);
      }
      held = flags.hold;
      last = now;
      lastV = v;
      for (const [toy, flying] of [...judged]) {
        const { at, rest } = flying;
        const toyNow = w.toys[toy];
        const flight = toyNow?.inFlight;
        if (toyNow?.sight && (flight || toyNow.then)) {
          if (!atEdge && apart(fit, at) > 1e-9) out.viewMoved++;
          if (!flight || toyNow.then) continue;
          // As drawn now: its disc against each dog's outline as the dog stands now, and the edges.
          const u = flightShare(flight, w.t), floor = arcFloorPoint(flight, u);
          const s = projectToScreen(fit, ASPECT, { ...floor, y: perchHeightAt(HOME, flight.to) + arcLift(flight, u) });
          const r = TOY_SIZE_M[toy] / (s.depth * Math.tan(fit.fov / 2)) / 2;
          if (s.y - r < 1) {
            for (const id of w.order) {
              const dog = w.dogs[id] as SimDog;
              const outline = dogOutline(fit, ASPECT, tossBody(ctx.packs.get(id)!, dog, HOME, rearsUp(dog)));
              out.overDog = Math.max(out.overDog, -discGap(outline, { x: s.x * ASPECT, y: s.y }, r) * 844);
            }
          }
          const inside = s.x * ASPECT - r >= 0 && s.x * ASPECT + r <= ASPECT && s.y - r >= 0;
          if (flying.whole && !inside && !flying.cut) {
            flying.cut = true;
            out.cut++;
          }
          if (inside && s.y + r <= 1) flying.whole = true;
          continue;
        }
        judged.delete(toy);
        if (lastEdge) out.gaveWay++;
        if (!toyNow || toyNow.heldBy) continue;
        // (The step it lands on: the follow has just carried on.)
        if (!flags.hold && !lastEdge) out.offRest = Math.max(out.offRest, apart(fit, rest));
        if (!onScreen(toyNow.pos, { aspect: ASPECT, fit, slack: [] })) out.outOfSight++;
      }
      if (flags.hold || flags.still) out.offWhileTossing += subjects.filter((s) => partlyOff(fit, s)).length / 60;
    }
  }
  return out;
}

describe('a toss in the follow view (gate G2 home.tossView)', () => {
  const button = play('button');
  const drag = play('drag');

  it('never eases out for a toss, from the button or the hand', () => {
    expect(button.widened).toBe(0);
    expect(drag.widened).toBe(0);
  });

  it('hands a released drag to the sim in the frame it is let go, whatever the camera is doing', () => {
    expect(drag.asked, JSON.stringify(drag)).toBeGreaterThan(150);
    // Only a toy a dog is nosing aside just then comes to rest first.
    expect(drag.atRest).toBeGreaterThan(0.97 * drag.asked);
    expect(drag.atOnce).toBe(drag.atRest);
  });

  it('keeps the pause before a button toss to the moment the camera takes to rest', () => {
    expect(button.asked, JSON.stringify(button)).toBeGreaterThan(150);
    // 0.43 s at most over these seeds, usually a frame or two. For the whole-floor view it was 2.5 s.
    expect(button.longestWaitS).toBeLessThan(0.75);
  });

  it('finds a clear way for most throws from the hand, and says so when there is none', () => {
    // Measured 2026-12-31 over these seeds: 153 of 167 drags flew and 14 found no clear way.
    expect(drag.noRoom / drag.asked).toBeLessThan(0.1);
    expect(drag.went / drag.asked).toBeGreaterThan(0.9);
    // A toy lying in view hops or rolls from its spot, so the button more often has no way just now:
    // 41 of 195, and 143 went.
    expect(button.noRoom / button.asked).toBeLessThan(0.22);
    expect(button.went / button.asked).toBeGreaterThan(0.72);
  });

  it('with no dog at the edge, judges a button toss in the very view drawn, and a drag in the view it came from, resting where it said', () => {
    expect(button.went - button.gaveWay).toBeGreaterThan(50);
    expect(button.viewMoved).toBe(0);
    expect(drag.offRest).toBeLessThan(0.02);
    expect(button.outOfSight + drag.outOfSight).toBe(0);
  });

  it('keeps a toy judged clear at the toss clear as drawn, also when the view gives way: whole in the picture and off every dog', () => {
    expect(button.gaveWay).toBeGreaterThan(10);
    expect(drag.gaveWay).toBeGreaterThan(5);
    expect(button.cut + drag.cut).toBe(0);
    // The dogs move after the toss, so a toy can come to the rim of an outline (5.4 and 6.3 px at most;
    // 12.0 px when the view never gave way). The outline stands 4 cm, about 10 px, outside the dog.
    expect(button.overDog).toBeLessThan(8);
    expect(drag.overDog).toBeLessThan(8);
  });

  it('never stops the camera dead as a hold begins', () => {
    expect(button.holdJolt).toBeLessThanOrEqual(FOLLOW.maxAccel);
    expect(drag.holdJolt).toBeLessThanOrEqual(FOLLOW.hurryAccel * 1.05);
    // A dog at the edge already: the follow goes on within its own hurried bound.
    expect(button.edgeJolt).toBeLessThanOrEqual(FOLLOW.hurryAccel * 1.05);
    expect(drag.edgeJolt).toBeLessThanOrEqual(FOLLOW.hurryAccel * 1.05);
  });

  it('keeps both dogs whole in the picture through every toss, but for an edge grazed for a few frames', () => {
    // 0.13 s and 0.15 s of 20 minutes with a toss every 6 s (20 s and 2 s when the view never gave way).
    expect(button.offWhileTossing).toBeLessThan(0.5);
    expect(drag.offWhileTossing).toBeLessThan(0.5);
  });
});
