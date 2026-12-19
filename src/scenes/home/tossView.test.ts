import { describe, expect, it } from 'vitest';
import { DOG_PACKS } from '../../dogs/registry';
import { TOY_IDS, type ToyId } from '../../game/ids';
import { nextRandom } from '../../sim/rng';
import { fakeContext } from '../../sim/testing';
import { tossView } from '../../sim/tossPath';
import type { Intent, World } from '../../sim/types';
import { createWorld, stepWorld } from '../../sim/world';
import { tossFrame } from '../../engine/tossFrame';
import type { TossViewAsk } from '../../engine/types';
import { createTossQueue, TOSS_STILL_WAIT_MS, TOSS_VIEW_WAIT_MS } from '../../shell/tossQueue';
import { blendFit, createCameraDirector, fitFarFraming, fitNearFraming, FOLLOW, projectToScreen, tossCameraOf, type CameraFit, type FramingSubject } from './camera';
import { HOME, perchHeightAt } from './layout';

/**
 * Gate G2 'home.tossView' (the follow-up to the decided Follow camera, 2026-12-18): in the follow
 * view about one toss in four to five found no clear spot, and with the camera held still for the toss
 * a dog could walk off the screen's edge. With 'widen' the camera eases out to the whole floor while
 * the player chooses a toy, each toss waits for it to stand there and is judged in that very view,
 * and the follow resumes once the toy is down. With 'stay' a toss waits only for the camera to come to
 * rest where it is. These runs play the Toy button through the shell's own toss queue
 * (shell/tossQueue.ts) and the game view's toss flags (engine/tossFrame.ts): the picker opens a
 * second before each pick, a toss every 6 s, on a 390x844 phone.
 */
const ASPECT = 390 / 844;
const EVERY_S = 6;
const PICKER_S = 1;
/** The longest a toss waits, as the shell's queue has it. */
const WAIT_S = (TOSS_VIEW_WAIT_MS + TOSS_STILL_WAIT_MS) / 1000;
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

/** The shell's toss target: a spot on the open floor in front of the player. */
function tossTarget(draw: () => number): { x: number; z: number } {
  const { floor } = HOME;
  return { x: floor.minX * 0.6 + (floor.maxX - floor.minX) * 0.6 * draw(), z: floor.minZ * 0.5 + (0.3 - floor.minZ * 0.5) * draw() };
}

/** Whether any of a dog's box (feet to just over its head, half a body out each side) is past a screen edge. */
function partlyOff(fit: CameraFit, s: FramingSubject): boolean {
  const reach = Math.max(0.5 * s.height, s.radius ?? 0);
  for (const x of [s.x - reach, s.x + reach]) {
    for (const z of [s.z - reach, s.z + reach]) {
      for (const y of [s.y, s.y + 1.15 * s.height]) {
        const p = projectToScreen(fit, ASPECT, { x, y, z });
        if (p.depth <= 0.1 || p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1) return true;
      }
    }
  }
  return false;
}

interface Played {
  readonly asked: number;
  readonly went: number;
  readonly noRoom: number;
  /** Frames a dog was partly past a screen edge while a toss waited for the view, waited to go or flew. */
  readonly offWhileTossing: number;
  /** Frames the drawn view differed from the one the toy in the air was judged in. */
  readonly viewMoved: number;
  readonly longestWaitS: number;
  /** The largest change of speed (m/s, each second) of the zoom, slide or rise as a hold began. */
  readonly holdJolt: number;
}

function play(option: 'widen' | 'stay'): Played {
  const ctx = fakeContext(DOG_PACKS);
  const roster = DOG_PACKS.map((p) => p.id);
  const heightOf = new Map(DOG_PACKS.map((p) => [p.id, p.model.heightM]));
  const radiusOf = new Map(DOG_PACKS.map((p) => [p.id, p.radius]));
  const near = fitNearFraming(ASPECT, HOME), far = fitFarFraming(ASPECT, HOME);
  let asked = 0, went = 0, noRoom = 0, offWhileTossing = 0, viewMoved = 0, longestWaitS = 0, holdJolt = 0;
  for (const seed of SEEDS) {
    let w: World = createWorld(ctx, { seed, roster });
    const draw = seeded(seed * 7919);
    const director = createCameraDirector();
    const queue = createTossQueue<{ toy: ToyId; to: { x: number; z: number }; since: number }>(option);
    let intents: Intent[] = w.order.map((dog) => ({ kind: 'call', dog }));
    /** The camera's toss flags last frame: what its readiness reports on (homeScene.tossViewReady). */
    let lastAsk: TossViewAsk = 'follow';
    const send = (toy: ToyId, to: { x: number; z: number }): void => {
      const camera = tossCameraOf(director, ASPECT);
      intents.push({ kind: 'toss-toy', toy, to, camera });
      open.set(toy, { view: tossView(HOME, [], camera).fit, until: w.toys[toy]?.sight?.until ?? null });
    };
    /** Each toss sent and not yet answered: the view it is judged in, and its toy's last sight line. */
    const open = new Map<ToyId, { view: CameraFit; until: number | null }>();
    /** The view each toy in the air was judged in. */
    const judged = new Map<ToyId, CameraFit>();
    let held = false;
    let last = director.framing;
    let lastV = { zoom: 0, pan: 0, lift: 0 };
    for (let step = 1; step <= SECONDS * 60; step++) {
      const t = step / 60;
      const ms = t * 1000;
      // The Care drawer: the toy picker opens a second before each pick, and is put away after it.
      if ((step + PICKER_S * 60) % (EVERY_S * 60) === 0) queue.choosing(true);
      if (step % (EVERY_S * 60) === 0) {
        const free = TOY_IDS.filter((toy) => w.toys[toy] && !w.toys[toy]?.heldBy);
        const toy = free[Math.floor(draw() * free.length)];
        if (toy) {
          asked++;
          queue.ask({ toy, to: tossTarget(draw), since: t }, ms);
        }
        queue.choosing(false);
      }
      // The shell's frame: waiting tosses go once the camera stands as they need, then the sim steps.
      const ready = lastAsk === 'widen' ? director.widened : director.resting;
      for (const q of queue.due(ms, ready)) {
        longestWaitS = Math.max(longestWaitS, t - q.since);
        send(q.toy, q.to);
      }
      w = stepWorld(w, intents, ctx);
      intents = [];
      queue.stepped();
      for (const e of w.events) {
        if (e.kind === 'no-room' && open.delete(e.toy)) noRoom++;
      }
      for (const [toy, o] of [...open]) {
        const sight = w.toys[toy]?.sight;
        if (sight && sight.until !== o.until) {
          went++;
          judged.set(toy, o.view);
          open.delete(toy);
        }
      }
      const subjects = w.order.map((id) => {
        const dog = w.dogs[id]!;
        return { x: dog.pos.x, z: dog.pos.z, y: perchHeightAt(HOME, dog.pos), height: heightOf.get(id) ?? 0.5, radius: radiusOf.get(id) };
      });
      // The game view: the toss flags from the world and the shell's ask.
      lastAsk = queue.cameraAsk(ms);
      const flags = tossFrame(w, lastAsk);
      const fit = director.step({ aspect: ASPECT, layout: HOME, subjects, dt: 1 / 60, reducedMotion: false, ...flags });
      const now = director.framing;
      const a = blendFit(near, far, last.zoom).position, b = blendFit(near, far, now.zoom).position;
      const v = { zoom: Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) * 60 * Math.sign(now.zoom - last.zoom), pan: (now.pan - last.pan) * 60, lift: (now.lift - last.lift) * 60 };
      if (flags.hold && !held) holdJolt = Math.max(holdJolt, Math.abs(v.zoom - lastV.zoom) * 60, Math.abs(v.pan - lastV.pan) * 60, Math.abs(v.lift - lastV.lift) * 60);
      held = flags.hold;
      last = now;
      lastV = v;
      for (const [toy, view] of [...judged]) {
        const toyNow = w.toys[toy];
        if (!toyNow?.sight || !(toyNow.inFlight || toyNow.then)) {
          judged.delete(toy);
          continue;
        }
        const moved = Math.hypot(fit.position.x - view.position.x, fit.position.y - view.position.y, fit.position.z - view.position.z);
        if (moved > 1e-9) viewMoved++;
      }
      if (flags.hold || flags.widen || flags.still) offWhileTossing += subjects.filter((s) => partlyOff(fit, s)).length;
    }
  }
  return { asked, went, noRoom, offWhileTossing, viewMoved, longestWaitS, holdJolt };
}

describe('a toss from the Toy button under the follow camera (gate G2 home.tossView)', () => {
  const widen = play('widen');
  const stay = play('stay');

  it('with the view widening, finds a clear spot about as often as the old wide view did', () => {
    expect(widen.asked).toBeGreaterThan(150);
    // Measured 2026-12-18 over these seeds, through the shell's queue: widening, 165 of 184 went and 6 found
    // no clear spot; holding the follow view (a toss waiting for the camera to rest), 139 of 196 went and 48 found none.
    expect(widen.noRoom / widen.asked, JSON.stringify({ widen, stay })).toBeLessThan(0.14);
    expect(widen.went / widen.asked).toBeGreaterThan(0.8);
    // Holding the follow view as it is finds no clear spot far more often.
    expect(stay.noRoom / stay.asked).toBeGreaterThan(widen.noRoom / widen.asked + 0.06);
  });

  it('judges each toss in the very view drawn while its toy flies, with either option', () => {
    expect(widen.went).toBeGreaterThan(0);
    expect(widen.viewMoved).toBe(0);
    expect(stay.went).toBeGreaterThan(0);
    expect(stay.viewMoved).toBe(0);
  });

  it('never stops the camera dead as a hold begins: it already stands still, with either option', () => {
    expect(widen.holdJolt).toBeLessThanOrEqual(FOLLOW.maxAccel);
    expect(stay.holdJolt).toBeLessThanOrEqual(FOLLOW.maxAccel);
  });

  it('keeps every dog whole on screen while a toss waits for the view, waits to go or flies', () => {
    expect(widen.offWhileTossing).toBe(0);
    // Held in the follow view, a dog walking on can leave it.
    expect(stay.offWhileTossing).toBeGreaterThan(0);
  });

  it('keeps the pause for the view short', () => {
    expect(widen.longestWaitS).toBeLessThan(TOSS_VIEW_WAIT_MS / 1000);
    // Coming to rest where it is takes a moment at most.
    expect(stay.longestWaitS).toBeLessThan(1.5);
    expect(WAIT_S).toBeGreaterThan(widen.longestWaitS);
  });
});
