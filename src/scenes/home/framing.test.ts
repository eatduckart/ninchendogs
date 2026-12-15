/**
 * The framing the family sees (gate G2's decided option, or its provisional one while the gate is
 * open) keeps every dog at home on screen, wherever the dogs go of their own accord or the player
 * sends them: wandering, resting on the sofa's seat or in the sunbeam, skipping off in play,
 * trotting off with a toy. Checked with the real dogs and the real home on the screens G2 is
 * compared on, with and without reduced motion. A fixed framing kept only for comparing may crop
 * (the close one does on a phone); it must never become the one the family sees while it does.
 */
import { describe, expect, it } from 'vitest';
import { gateValue } from '../../config/gates';
import { DOG_PACKS } from '../../dogs/registry';
import { cameraModeFrom } from '../../engine/types';
import type { SimDog } from '../../sim/state';
import { fakeContext, randomPlay } from '../../sim/testing';
import { SIM_DT, type Intent, type World } from '../../sim/types';
import { createWorld, stepWorld } from '../../sim/world';
import { createCameraDirector, fitHomeCamera, projectToScreen, type CameraFit, type FramingSubject } from './camera';
import { HOME, perchHeightAt } from './layout';

const SCREENS = [[390, 844], [884, 1104], [360, 780]] as const;
const ctx = fakeContext(DOG_PACKS);
const ROSTER = DOG_PACKS.map((p) => p.id);
const heightOf = new Map(DOG_PACKS.map((p) => [p.id, p.model.heightM]));
const radiusOf = new Map(DOG_PACKS.map((p) => [p.id, p.radius]));

type Body = FramingSubject & { readonly reach: number };

const subjectsOf = (world: World): Body[] => world.order.map((id) => {
  const dog = world.dogs[id] as SimDog;
  return { x: dog.pos.x, z: dog.pos.z, y: perchHeightAt(HOME, dog.pos), height: heightOf.get(id) ?? 0.5, reach: radiusOf.get(id) ?? 0.2 };
});

/** A dog's whole body on screen: its navigation circle at its feet and at the top of its head. */
function onScreen(fit: CameraFit, aspect: number, s: Body): boolean {
  return [s.y, s.y + s.height].every((y) => [[-1, 0], [1, 0], [0, -1], [0, 1]].every(([dx, dz]) => {
    const p = projectToScreen(fit, aspect, { x: s.x + dx! * s.reach, y, z: s.z + dz! * s.reach });
    return p.depth > 0 && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1;
  }));
}

/** Seconds of a run in which some dog was (partly) off screen, and what it was doing then. */
function offScreenTime(w: number, h: number, seed: number, played: boolean, reducedMotion: boolean, seconds: number, sleepy = false): { off: number; what: string[]; napped: number } {
  const aspect = w / h;
  const director = createCameraDirector(cameraModeFrom(gateValue('home.camera', false)));
  let world = createWorld(ctx, { seed, roster: ROSTER });
  // Ready for a nap: each dog soon curls up in its own nap spot (the sofa's seat, the sunbeam).
  if (sleepy) {
    world = { ...world, dogs: Object.fromEntries(world.order.map((id) => {
      const dog = world.dogs[id] as SimDog;
      return [id, { ...dog, wants: { ...dog.wants, rest: 0.65 } }];
    })) };
  }
  // The session opens as the shell opens it: every dog is called over to say hello.
  let intents: readonly Intent[] = ROSTER.map((dog) => ({ kind: 'call' as const, dog }));
  const play = played ? randomPlay(seed * 7, ROSTER) : () => [];
  let off = 0;
  let napped = 0;
  const what = new Set<string>();
  for (let i = 0; i < seconds / SIM_DT; i++) {
    world = stepWorld(world, intents, ctx);
    intents = play(world);
    const subjects = subjectsOf(world);
    const fit = director.step({ aspect, layout: HOME, subjects, dt: SIM_DT, reducedMotion });
    for (const id of world.order) if (world.dogs[id]?.posture === 'nap') napped += SIM_DT;
    if (i === 0) continue;
    const out = subjects.filter((s) => !onScreen(fit, aspect, s));
    if (out.length === 0) continue;
    off += SIM_DT;
    for (const s of out) {
      const id = world.order[subjects.indexOf(s)] as string;
      what.add(`${(world.dogs[id] as SimDog).mind.routine.kind} at ${s.x.toFixed(2)}, ${s.z.toFixed(2)}`);
    }
  }
  return { off, what: [...what].slice(0, 8), napped };
}

describe('the framing the family sees', () => {
  it.each(SCREENS)('keeps both dogs on screen through long, busy and quiet stretches on %i x %i', (w, h) => {
    for (const [seed, played, sleepy] of [[3, false, false], [4, false, true], [5, true, false], [7, false, true]] as const) {
      const { off, what, napped } = offScreenTime(w, h, seed, played, false, 150, sleepy);
      if (sleepy) expect(napped, `seed ${seed}: the dogs nap in their spots`).toBeGreaterThan(5);
      expect(off, `seed ${seed}${played ? ' with play' : ''}${sleepy ? ', sleepy' : ''}: ${what.join('; ')}`).toBe(0);
    }
  });

  it.each(SCREENS)('keeps both dogs on screen with reduced motion on, without moving by itself, on %i x %i', (w, h) => {
    for (const [seed, played, sleepy] of [[6, true, false], [8, false, true]] as const) {
      const { off, what } = offScreenTime(w, h, seed, played, true, 150, sleepy);
      expect(off, what.join('; ')).toBe(0);
    }
  });

  it('the wide framing, fixed, keeps the whole floor and every perch in view at every size', () => {
    for (const [w, h] of SCREENS) {
      const aspect = w / h;
      const fit = fitHomeCamera(aspect, HOME);
      const places: Body[] = [];
      for (let x = HOME.floor.minX; x <= HOME.floor.maxX + 1e-9; x += 0.15) {
        for (let z = HOME.floor.minZ; z <= HOME.floor.maxZ + 1e-9; z += 0.15) places.push({ x, z, y: 0, height: 0.5, reach: 0 });
      }
      for (const perch of HOME.perches ?? []) places.push({ ...HOME.spots[perch.spot], y: perch.height, height: 0.5, reach: 0.2 });
      for (const place of places) expect(onScreen(fit, aspect, place), `${w}x${h} at ${place.x.toFixed(2)}, ${place.z.toFixed(2)}`).toBe(true);
    }
  });
});
