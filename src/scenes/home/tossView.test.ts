import { describe, expect, it } from 'vitest';
import { DOG_PACKS } from '../../dogs/registry';
import { TOY_IDS, type ToyId } from '../../game/ids';
import { nextRandom } from '../../sim/rng';
import { fakeContext } from '../../sim/testing';
import { tossView } from '../../sim/tossPath';
import type { Intent, World } from '../../sim/types';
import { createWorld, stepWorld } from '../../sim/world';
import { createCameraDirector, projectToScreen, tossCameraOf, type CameraFit, type FramingSubject } from './camera';
import { HOME, perchHeightAt } from './layout';

/**
 * Gate G2 'home.tossView' (the follow-up to the decided Follow camera, 2026-12-18): in the follow
 * view about one toss in four to five found no clear spot, and with the camera held still for the toss
 * a dog could walk off the screen's edge. With 'widen' the camera eases out to the whole floor while
 * the player chooses a toy, each toss waits for it to stand there and is judged in that very view,
 * and the follow resumes once the toy is down. These runs play the Toy button as the shell does: the
 * picker opens a second before each pick, a toss every 6 s, on a 390x844 phone.
 */
const ASPECT = 390 / 844;
const EVERY_S = 6;
const PICKER_S = 1;
/** As the shell's TOSS_VIEW_WAIT_MS: past this a toss goes in the view as it is. */
const WAIT_S = 5;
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
}

function play(option: 'widen' | 'stay'): Played {
  const ctx = fakeContext(DOG_PACKS);
  const roster = DOG_PACKS.map((p) => p.id);
  const heightOf = new Map(DOG_PACKS.map((p) => [p.id, p.model.heightM]));
  const radiusOf = new Map(DOG_PACKS.map((p) => [p.id, p.radius]));
  let asked = 0, went = 0, noRoom = 0, offWhileTossing = 0, viewMoved = 0, longestWaitS = 0;
  for (const seed of SEEDS) {
    let w: World = createWorld(ctx, { seed, roster });
    const draw = seeded(seed * 7919);
    const director = createCameraDirector();
    let intents: Intent[] = w.order.map((dog) => ({ kind: 'call', dog }));
    let choosing = false;
    const send = (toy: ToyId, to: { x: number; z: number }): void => {
      const camera = tossCameraOf(director, ASPECT);
      intents.push({ kind: 'toss-toy', toy, to, camera });
      open.set(toy, { view: tossView(HOME, [], camera).fit, until: w.toys[toy]?.sight?.until ?? null });
    };
    const waiting: { toy: ToyId; to: { x: number; z: number }; since: number }[] = [];
    /** Each toss sent and not yet answered: the view it is judged in, and its toy's last sight line. */
    const open = new Map<ToyId, { view: CameraFit; until: number | null }>();
    /** The view each toy in the air was judged in. */
    const judged = new Map<ToyId, CameraFit>();
    for (let step = 1; step <= SECONDS * 60; step++) {
      const t = step / 60;
      if (option === 'widen' && (step + PICKER_S * 60) % (EVERY_S * 60) === 0) choosing = true;
      if (step % (EVERY_S * 60) === 0) {
        choosing = false;
        const free = TOY_IDS.filter((toy) => w.toys[toy] && !w.toys[toy]?.heldBy);
        const toy = free[Math.floor(draw() * free.length)];
        if (toy) {
          asked++;
          const to = tossTarget(draw);
          if (option === 'widen') waiting.push({ toy, to, since: t });
          else send(toy, to);
        }
      }
      // The shell: a toss waiting for the wider view goes once the camera stands in it.
      const oldest = waiting[0];
      if (oldest && (director.widened || t - oldest.since >= WAIT_S)) {
        for (const q of waiting.splice(0)) {
          longestWaitS = Math.max(longestWaitS, t - q.since);
          send(q.toy, q.to);
        }
      }
      w = stepWorld(w, intents, ctx);
      intents = [];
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
      // gameView: a toy waiting to go or in the air holds the camera; the shell asks it to widen meanwhile.
      const tossing = Object.values(w.toys).some((toy) => !!toy && (!!toy.asked || (!!toy.sight && (!!toy.inFlight || !!toy.then))));
      const fit = director.step({ aspect: ASPECT, layout: HOME, subjects, dt: 1 / 60, reducedMotion: false, hold: tossing, widen: option === 'widen' && (choosing || waiting.length > 0) });
      for (const [toy, view] of [...judged]) {
        const now = w.toys[toy];
        if (!now?.sight || !(now.inFlight || now.then)) {
          judged.delete(toy);
          continue;
        }
        const moved = Math.hypot(fit.position.x - view.position.x, fit.position.y - view.position.y, fit.position.z - view.position.z);
        if (moved > 1e-9) viewMoved++;
      }
      if (tossing || waiting.length > 0) offWhileTossing += subjects.filter((s) => partlyOff(fit, s)).length;
    }
  }
  return { asked, went, noRoom, offWhileTossing, viewMoved, longestWaitS };
}

describe('a toss from the Toy button under the follow camera (gate G2 home.tossView)', () => {
  const widen = play('widen');
  const stay = play('stay');

  it('with the view widening, finds a clear spot about as often as the old wide view did', () => {
    expect(widen.asked).toBeGreaterThan(150);
    // Measured 2026-12-18 over these seeds: widening, 163 of 188 went and 14 found no clear spot;
    // holding the follow view, 143 of 195 went and 50 found none.
    expect(widen.noRoom / widen.asked, JSON.stringify({ widen, stay })).toBeLessThan(0.14);
    expect(widen.went / widen.asked).toBeGreaterThan(0.8);
    // Holding the follow view as it is finds no clear spot far more often.
    expect(stay.noRoom / stay.asked).toBeGreaterThan(widen.noRoom / widen.asked + 0.06);
  });

  it('judges each toss in the very view drawn while its toy flies', () => {
    expect(widen.went).toBeGreaterThan(0);
    expect(widen.viewMoved).toBe(0);
  });

  it('keeps every dog whole on screen while a toss waits for the view, waits to go or flies', () => {
    expect(widen.offWhileTossing).toBe(0);
    // Held in the follow view, a dog walking on can leave it.
    expect(stay.offWhileTossing).toBeGreaterThan(0);
  });

  it('keeps the pause for the view short', () => {
    expect(widen.longestWaitS).toBeLessThan(WAIT_S);
  });
});
