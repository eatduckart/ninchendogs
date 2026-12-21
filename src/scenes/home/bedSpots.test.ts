import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it } from 'vitest';
import { distance } from '../../sim/math';
import { hopEnd, isFree, perchEntry, perchRoute } from '../../sim/navigation';
import type { SimDog } from '../../sim/state';
import { fakeContext, fakePack, runFor } from '../../sim/testing';
import { propVolumes } from '../../sim/tossPath';
import { createWorld } from '../../sim/world';
import { roomSubjects } from './camera';
import { HOME, perchHeightAt, type HomeLayout } from './layout';
import { createHomeMaterials } from './materials';
import { buildProps } from './props';
import { silentCanvas } from './silentCanvas';
import { surfaceUnder, toyGround } from './toyHandoff';

const { 'bed-1': at, ...spots } = HOME.spots;
const plan: HomeLayout = {
  ...HOME, spots, obstacles: HOME.obstacles.filter((o) => distance(o, at) > 0),
  perches: HOME.perches?.filter((p) => p.spot !== 'bed-1'),
};

describe('bed spots on a floor plan', () => {
  it('draws just the bed on the plan, with the same bowls and basket', () => {
    silentCanvas();
    const engine = new NullEngine();
    try {
      const scene = new Scene(engine);
      const props = buildProps(scene, plan, createHomeMaterials(scene));
      const names = props.casters.map((m) => m.name);
      expect(names.filter((name) => name.startsWith('bed '))).toEqual(['bed 2 rim', 'bed 2 cushion', 'bed 2 base']);
      expect(names).toEqual(expect.arrayContaining(['food bowl glaze', 'water bowl glaze', 'toy basket']));
    } finally {
      engine.dispose();
    }
  });

  it('uses the clear floor even when a previous perch list is supplied', () => {
    const layout = { ...plan, perches: HOME.perches };
    const seat = HOME.perches!.find((p) => p.spot === 'bed-1')!;
    expect(layout.bedUnder(at, 0.22)).toBeNull();
    expect(layout.bedUnder(spots['bed-2'], 0.22)).toBe(spots['bed-2']);
    // Obstacles are unlabelled circles. The plan must remove the rim along with its bed.
    expect(isFree(at, 0.22, { ...layout, obstacles: HOME.obstacles })).toBe(false);
    expect(isFree(at, 0.22, layout)).toBe(true);
    expect(perchHeightAt(layout, at)).toBe(0);
    expect(surfaceUnder(layout, at)).toBe(0);
    expect(toyGround(layout, at, null)).toBe(0);
    expect(toyGround(layout, at, at)).toBe(0);
    expect(perchEntry(layout, seat, 0.22)).toBeNull();
    expect(hopEnd(at, 0.22, layout)).toBeNull();
    expect(perchRoute(spots.rug, at, 0.22, layout)).toEqual({ target: at, hop: false });
    expect(roomSubjects(layout)).toEqual(roomSubjects(plan));
    expect(roomSubjects(plan)).toHaveLength(roomSubjects(HOME).length - 1);
    expect(propVolumes(layout)).toEqual(propVolumes(HOME).filter((p) => p.kind !== 'round' || distance(p.at, at) > 0));
  });

  it('leaves the sofa available to movement, framing and tosses with both beds put away', () => {
    const { 'bed-2': second, ...rest } = spots;
    const layout: HomeLayout = {
      ...plan, spots: rest, obstacles: plan.obstacles.filter((o) => distance(o, second) > 0),
      perches: plan.perches?.filter((p) => p.spot !== 'bed-2'),
    };
    for (const centre of [at, second]) {
      expect(layout.bedUnder(centre, 0.22)).toBeNull();
      expect(isFree(centre, 0.22, layout)).toBe(true);
    }
    expect(roomSubjects(layout)).toHaveLength(roomSubjects(HOME).length - 2);
    expect(propVolumes(layout)).toEqual(propVolumes(plan).filter((p) => p.kind !== 'round' || distance(p.at, second) > 0));
    expect(surfaceUnder(layout, rest.sofa)).toBeGreaterThan(0);
    expect(toyGround(layout, rest.sofa, null)).toBe(surfaceUnder(HOME, rest.sofa));
    expect(perchHeightAt(layout, rest.sofa)).toBeGreaterThan(0);
    expect(perchHeightAt(layout, rest.sofa)).toBe(perchHeightAt(HOME, rest.sofa));
  });

  it.each([
    { list: 'current', layout: plan },
    { list: 'previous', layout: { ...plan, perches: HOME.perches } },
  ])('keeps the rug available with the $list perch list when a preferred bed is elsewhere', ({ layout }) => {
    const pack = fakePack('a', 'steady');
    expect(pack.preferences.napSpot).toBe('bed-1');
    const ctx = { ...fakeContext([pack]), layout };
    const start = createWorld(ctx, { seed: 4, roster: [pack.id] });
    const dog = start.dogs.a as SimDog;
    const world = { ...start, dogs: { a: { ...dog, wants: { ...dog.wants, rest: 0.9 } } } };
    let approaching = false;
    let settled = false;
    runFor(world, ctx, 40, () => [], (_, next) => {
      const d = next.dogs.a as SimDog;
      const routine = d.mind.routine;
      if (routine.kind === 'rest' && routine.posture === 'nap' && distance(d.pos, spots.rug) > 0.3) {
        expect(routine.facing).toBeNull();
        approaching = true;
      }
      if (d.posture !== 'nap' || d.posturePhase !== 'hold') return;
      expect(distance(d.pos, spots.rug)).toBeLessThan(0.06);
      expect(perchHeightAt(layout, d.pos)).toBe(0);
      settled = true;
    });
    expect(approaching).toBe(true);
    expect(settled).toBe(true);
  });
});
