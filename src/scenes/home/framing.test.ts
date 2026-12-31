/**
 * The follow camera (gate G2, decided 2026-12-17) keeps every dog at home on screen, wherever the
 * dogs go of their own accord or the player sends them: wandering, resting on the sofa's seat or in
 * the sunbeam, skipping off in play, trotting off after a toy tossed to a front corner. Checked with
 * the real dogs and the real home on a phone, a large unfolded screen, a small phone and a tall
 * narrow cover screen, with and without reduced motion. Tosses go as the game sends them: through the
 * shell's toss queue in the follow view (gate G2 home.tossView, the owner's words of 2026-12-31: no
 * zoomed-out view), the camera told of each by the game view's toss flags (held while the toy flies).
 * The hold gives way when a dog reaches the edge of the picture. A dog in a hurry can still graze the
 * edge for a few frames then: counted by itself, with its own ceiling. At every other time both dogs
 * stay whole on screen.
 */
import { describe, expect, it } from 'vitest';
import { TOY_IDS } from '../../game/ids';
import { DOG_PACKS } from '../../dogs/registry';
import type { SimDog } from '../../sim/state';
import { fakeContext, randomPlay } from '../../sim/testing';
import { SIM_DT, type Intent, type SimContext, type World } from '../../sim/types';
import { createWorld, stepWorld } from '../../sim/world';
import { tossFrame } from '../../engine/tossFrame';
import { createTossQueue } from '../../shell/tossQueue';
import { createCameraDirector, fitFarFraming, FOLLOW, projectToScreen, tossCameraOf, type CameraFit, type FramingSubject } from './camera';
import { HOME, perchHeightAt, type HomeLayout } from './layout';

const SCREENS = [[390, 844], [884, 1104], [360, 780], [412, 1011], [340, 810], [1280, 800]] as const;
const ROSTER = DOG_PACKS.map((p) => p.id);
const heightOf = new Map(DOG_PACKS.map((p) => [p.id, p.model.heightM]));
const radiusOf = new Map(DOG_PACKS.map((p) => [p.id, p.radius]));

type Body = FramingSubject & { readonly reach: number };

/** As the game frames them: where each dog stands, how tall it is and its navigation radius. */
const subjectsOf = (world: World, layout: HomeLayout): Body[] => world.order.map((id) => {
  const dog = world.dogs[id] as SimDog;
  const radius = radiusOf.get(id) ?? 0.2;
  return { x: dog.pos.x, z: dog.pos.z, y: perchHeightAt(layout, dog.pos), height: heightOf.get(id) ?? 0.5, radius, reach: radius };
});

/**
 * The corners of the box a dog fills, as the camera keeps it (camera.ts subjectPoints): from its feet
 * to just over its head, and half its height (never less than its navigation radius) out each side.
 */
const corners = [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const;

function bodyInView(fit: CameraFit, aspect: number, s: Body) {
  const out = Math.max(0.5 * s.height, s.reach);
  let onScreen = true, lowest = 0;
  for (const y of [s.y, s.y + 1.15 * s.height]) {
    for (const [dx, dz] of corners) {
      const p = projectToScreen(fit, aspect, { x: s.x + dx * out, y, z: s.z + dz * out });
      if (y === s.y) lowest = Math.max(lowest, p.y);
      if (!(p.depth > 0 && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1)) onScreen = false;
    }
  }
  return { onScreen, lowest };
}

/** A place on the floor (or a perch) on screen: the point itself and its navigation circle, at its feet and `height` above. */
function placeOnScreen(fit: CameraFit, aspect: number, s: Body): boolean {
  return [s.y, s.y + s.height].every((y) => [[-1, 0], [1, 0], [0, -1], [0, 1]].every(([dx, dz]) => {
    const p = projectToScreen(fit, aspect, { x: s.x + dx! * s.reach, y, z: s.z + dz! * s.reach });
    return p.depth > 0 && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1;
  }));
}

type Kind = 'quiet' | 'play' | 'sleepy' | 'corners';

interface Run {
  /** Seconds some dog was (partly) off screen with the camera free to follow, and what it was doing then. */
  off: number;
  /** The same while a toss held the view, until every dog was whole on screen again. */
  heldOff: number;
  what: string[];
  napped: number;
  /** The camera's fastest speed (m/s) and the largest change of its velocity between frames (m/s). */
  fastest: number;
  jolt: number;
  /** The lowest any dog's feet came on screen with the camera free to follow (share of the height from the top). */
  lowest: number;
  /** The same while a toss held the view, until the dogs were back above the line. */
  heldLowest: number;
}

function run(ctx: SimContext, w: number, h: number, seed: number, kind: Kind, reducedMotion: boolean, seconds: number): Run {
  const aspect = w / h;
  const director = createCameraDirector();
  const extra = ctx.layout.floor.maxX - HOME.floor.maxX;
  let world = createWorld(ctx, { seed, roster: ROSTER });
  // Ready for a nap: each dog soon curls up in its own nap spot (the sofa's seat, the sunbeam).
  if (kind === 'sleepy') {
    world = { ...world, dogs: Object.fromEntries(world.order.map((id) => {
      const dog = world.dogs[id] as SimDog;
      return [id, { ...dog, wants: { ...dog.wants, rest: 0.65 } }];
    })) };
  }
  // The session opens as the shell opens it: every dog is called over to say hello.
  let intents: readonly Intent[] = ROSTER.map((dog) => ({ kind: 'call' as const, dog }));
  const play = kind === 'play' ? randomPlay(seed * 7, ROSTER) : () => [];
  let toss = (seed * 2654435761) >>> 0 || 1;
  const next = (): number => {
    toss = (toss * 1664525 + 1013904223) >>> 0;
    return toss / 4294967296;
  };
  const result: Run = { off: 0, heldOff: 0, what: [], napped: 0, fastest: 0, jolt: 0, lowest: 0, heldLowest: 0 };
  const tosses = createTossQueue<{ toy: (typeof TOY_IDS)[number]; to: { x: number; z: number } }>();
  /** A toss holds the view, or held it when a dog walked past an edge and the view is still easing back to it. */
  let held = false;
  let last: CameraFit | null = null;
  let lastVelocity: { x: number; y: number; z: number } | null = null;
  const what = new Set<string>();
  for (let i = 0; i < seconds / SIM_DT; i++) {
    const ms = i * SIM_DT * 1000;
    // The shell: a waiting toss goes once the camera rests, judged in the view drawn.
    const sent: Intent[] = tosses.due(ms, director.resting).map(({ toy, to }) => ({ kind: 'toss-toy', toy, to, camera: tossCameraOf(director, aspect) }));
    world = stepWorld(world, [...intents, ...sent], ctx);
    tosses.stepped();
    if (kind === 'corners') {
      // A toy tossed to a front corner every four seconds (the picker open a second first): the dogs
      // trot off after it, often apart.
      const side = next() < 0.5 ? -1 : 1;
      const toy = TOY_IDS[Math.floor(next() * TOY_IDS.length)]!;
      const to = { x: side * (1.2 + extra + 0.3 * next()), z: 0.85 + 0.15 * next() };
      if (i % 240 === 0 && i > 180) tosses.ask({ toy, to }, ms);
      intents = [];
    } else {
      // The player's tosses in play go through the shell's queue too, as the Toy button sends them.
      const others: Intent[] = [];
      for (const intent of play(world)) {
        if (intent.kind === 'toss-toy') tosses.ask({ toy: intent.toy, to: intent.to }, ms);
        else others.push(intent);
      }
      intents = others;
    }
    const subjects = subjectsOf(world, ctx.layout);
    const flags = tossFrame(world, tosses.cameraAsk());
    const fit = director.step({ aspect, layout: ctx.layout, subjects, dt: SIM_DT, reducedMotion, ...flags });
    for (const id of world.order) if (world.dogs[id]?.posture === 'nap') result.napped += SIM_DT;
    if (last) {
      const velocity = { x: (fit.position.x - last.position.x) / SIM_DT, y: (fit.position.y - last.position.y) / SIM_DT, z: (fit.position.z - last.position.z) / SIM_DT };
      result.fastest = Math.max(result.fastest, Math.hypot(velocity.x, velocity.y, velocity.z));
      if (lastVelocity) result.jolt = Math.max(result.jolt, Math.hypot(velocity.x - lastVelocity.x, velocity.y - lastVelocity.y, velocity.z - lastVelocity.z));
      lastVelocity = velocity;
    }
    last = fit;
    if (i === 0) continue;
    const out: Body[] = [];
    let low = 0;
    for (const s of subjects) {
      const { onScreen, lowest } = bodyInView(fit, aspect, s);
      low = Math.max(low, lowest);
      if (!onScreen) out.push(s);
    }
    held = flags.hold || flags.still || (held && (out.length > 0 || low >= FOLLOW.safe.bottom + 0.01));
    if (held) result.heldLowest = Math.max(result.heldLowest, low);
    else result.lowest = Math.max(result.lowest, low);
    if (out.length === 0) continue;
    if (held) {
      result.heldOff += SIM_DT;
      continue;
    }
    result.off += SIM_DT;
    for (const s of out) {
      const id = world.order[subjects.indexOf(s)] as string;
      what.add(`${(world.dogs[id] as SimDog).mind.routine.kind} at ${s.x.toFixed(2)}, ${s.z.toFixed(2)}`);
    }
  }
  return { ...result, what: [...what].slice(0, 8) };
}

describe.each(['today', 'wider'] as const)('the follow camera in the %s room', (size) => {
  const ctx = fakeContext(DOG_PACKS, { features: { 'home.room': size } });
  const { layout } = ctx;

  it.each(SCREENS)('keeps both dogs on screen and above the Care button, calmly, through long, busy and quiet stretches on %i x %i', (w, h) => {
    const runs: [number, Kind][] = [[3, 'quiet'], [4, 'sleepy'], [5, 'play'], [7, 'sleepy'], [12, 'play'], [21, 'corners'], [26, 'corners']];
    // Of seeds 1 to 40, those that took a dog's feet past the line below on a wide screen, and of 1 to 240 the
    // three that did in the wider room until it kept a floor of its own (camera.ts WIDER_ROOM_FLOOR, 2026-12-31).
    if (w > h) for (const seed of [1, 3, 5, 7, 8, 12, 16, 24, 29, 31, 35, 61, 112, 162]) runs.push([seed, 'corners']);
    // A quiet stretch in which a dog's body went past the side edge for 0.1 to 0.2 s on narrow phones, while the view
    // of the wider room began to widen no sooner than in the usual one (camera.ts reaimZoom, 2026-12-31).
    if (size === 'wider') runs.push([15, 'quiet']);
    for (const [seed, kind] of runs) {
      const { off, heldOff, what, napped, fastest, jolt, lowest, heldLowest } = run(ctx, w, h, seed, kind, false, 150);
      const label = `seed ${seed}, ${kind}`;
      if (kind === 'sleepy') expect(napped, `${label}: the dogs nap in their spots`).toBeGreaterThan(5);
      expect(off, `${label}: ${what.join('; ')}`).toBe(0);
      // Held for a toss: 0 s in 49 of the 52 corner runs in the two rooms and 0.2 to 0.3 s in three, with toys
      // thrown every few seconds (2026-12-31).
      expect(heldOff, `${label}, while a toss holds the view`).toBeLessThan(0.3);
      // The dogs' feet stay clear of the Care button (a hair of give while the view catches up).
      expect(lowest, label).toBeLessThan(FOLLOW.safe.bottom + 0.01);
      // The same line while a toss holds the view, counted by itself (0.865 at most here, 2026-12-31).
      expect(heldLowest, `${label}, while a toss holds the view`).toBeLessThan(FOLLOW.safe.bottom + 0.01);
      // No whip: under 3.6 m/s even when catching up with a trotting dog, and the velocity, in any
      // direction, changes by under a quarter of a metre a second from one frame to the next.
      expect(fastest, label).toBeLessThan(3.6);
      expect(jolt, label).toBeLessThan(0.25);
    }
    // (Seven or eight stretches of 150 s of the whole sim, up to twenty-two on the wide screen: given time when the machine runs every suite at once.)
  }, 120_000);

  it.each(SCREENS)('keeps both dogs on screen with reduced motion on, without moving by itself, on %i x %i', (w, h) => {
    for (const [seed, kind] of [[6, 'play'], [8, 'sleepy'], [21, 'corners']] as const) {
      const { off, heldOff, what, fastest, lowest } = run(ctx, w, h, seed, kind, true, 150);
      expect(off, what.join('; ')).toBe(0);
      expect(heldOff).toBe(0);
      expect(lowest).toBeLessThan(FOLLOW.safe.bottom + 0.01);
      expect(fastest).toBe(0);
    }
  }, 120_000);

  it('at its far framing keeps the whole floor and every perch in view at every size', () => {
    for (const [w, h] of SCREENS) {
      const aspect = w / h;
      const fit = fitFarFraming(aspect, layout);
      const places: Body[] = [];
      for (let x = layout.floor.minX; x <= layout.floor.maxX + 1e-9; x += 0.15) {
        for (let z = layout.floor.minZ; z <= layout.floor.maxZ + 1e-9; z += 0.15) places.push({ x, z, y: 0, height: 0.5, reach: 0 });
      }
      for (const perch of layout.perches ?? []) {
        const spot = layout.spots[perch.spot];
        if (!spot) throw new Error('each perch needs its own spot');
        places.push({ ...spot, y: perch.height, height: 0.5, reach: 0.2 });
      }
      for (const place of places) expect(placeOnScreen(fit, aspect, place), `${w}x${h} at ${place.x.toFixed(2)}, ${place.z.toFixed(2)}`).toBe(true);
    }
  });
});
