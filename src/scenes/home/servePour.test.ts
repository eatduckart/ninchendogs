import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, describe, expect, it } from 'vitest';
import { DOG_PACKS } from '../../dogs/registry';
import { FOOD_IDS } from '../../game/ids';
import { fakeContext } from '../../sim/testing';
import type { BowlState, World } from '../../sim/types';
import { createWorld, stepWorld } from '../../sim/world';
import { createHomeScene } from './homeScene';
import { HOME } from './layout';
import { createHomeMaterials } from './materials';
import { BOWL_INSIDE } from './props';
import { buildServePour, createPourSequence, clearForPour, pourReach, POUR_SECONDS, POUR_SWEEP } from './servePour';
import { silentCanvas } from './silentCanvas';

const empty: BowlState = { food: null, foodLeft: 0, water: 0.3 };
const serving: BowlState = { ...empty, food: 'kibble', foodLeft: 1 };

describe('the visual serving sequence', () => {
  it('begins one pour on a rise, and completes within one second', () => {
    const sequence = createPourSequence();
    expect(sequence.frame(empty, 0, true).pour).toBeNull();
    expect(sequence.frame(serving, 0, true).pour).toEqual({ food: 'kibble', seconds: 0 });
    let shown = 0;
    for (let i = 1; i < 10; i++) {
      const frame = sequence.frame(serving, 0.1, true);
      expect(frame.pour?.seconds).toBeCloseTo(i / 10);
      expect(frame.bowls.foodLeft).toBeGreaterThanOrEqual(shown);
      expect(frame.bowls.water).toBe(serving.water);
      shown = frame.bowls.foodLeft;
    }
    expect(sequence.frame(serving, 0.11, true)).toEqual({ bowls: serving, pour: null });
    expect(sequence.frame(serving, 0.1, true).pour).toBeNull();
  });

  it('begins on a different food or a fresh serving, and eating never begins a pour', () => {
    const sequence = createPourSequence();
    expect(sequence.frame(serving, 0, true).pour).toBeNull();
    const partial = { ...serving, foodLeft: 0.4 };
    expect(sequence.frame(partial, 0.1, true)).toEqual({ bowls: partial, pour: null });
    expect(sequence.frame(serving, 0.1, true).pour?.food).toBe('kibble');
    const other = { ...serving, food: 'salmon' as const };
    expect(sequence.frame(other, 0.1, true).pour).toEqual({ food: 'salmon', seconds: 0 });
    const enjoyed = { ...other, foodLeft: 0.95 };
    expect(sequence.frame(enjoyed, 0.1, true)).toEqual({ bowls: enjoyed, pour: null });
  });

  it('serves at once when motion is reduced or the space is occupied, including mid-pour', () => {
    const sequence = createPourSequence();
    sequence.frame(empty, 0, true);
    expect(sequence.frame(serving, 0.01, false)).toEqual({ bowls: serving, pour: null });
    expect(sequence.frame(serving, 0.1, true).pour).toBeNull();
    sequence.frame({ ...serving, foodLeft: 0.7 }, 0.1, true);
    expect(sequence.frame(serving, 0.1, true).pour).not.toBeNull();
    expect(sequence.frame(serving, 0.1, false)).toEqual({ bowls: serving, pour: null });
    expect(sequence.frame(serving, 0.1, true).pour).toBeNull();
  });
});

describe('the serving space', () => {
  const bowl = { x: 0, z: 0 };
  const reach = 0.26;
  it('keeps the complete route and bowl clear, including an approach between draws', () => {
    const edge = POUR_SWEEP.maxX + reach;
    const broad = { from: { x: edge + 0.01, z: 0 }, to: { x: edge + 0.02, z: 0 }, reach };
    const near = { from: { x: edge - 0.01, z: 0 }, to: { x: edge + 0.01, z: 0 }, reach };
    const crossing = { from: { x: -edge - 0.1, z: 0 }, to: { x: edge + 0.1, z: 0 }, reach };
    expect(clearForPour(bowl, [broad])).toBe(true);
    expect(clearForPour(bowl, [broad, near])).toBe(false);
    expect(clearForPour(bowl, [crossing])).toBe(false);
  });

  it('finds ordinary clear moments in the room, with the same instant serving and care response', () => {
    const ctx = fakeContext(DOG_PACKS);
    const roster = DOG_PACKS.map(({ id }) => id);
    let world = createWorld(ctx, { roster, seed: 42 });
    const at = HOME.spots['food-bowl'];
    let clearMoments = 0;
    let chosen: World | null = null;
    for (let i = 0; i < 600; i++) {
      const next = stepWorld(world, i === 0 ? roster.map((dog) => ({ kind: 'call', dog })) : [], ctx);
      const clear = clearForPour(at, DOG_PACKS.map((pack) => ({
        from: world.dogs[pack.id].pos, to: next.dogs[pack.id].pos, reach: pourReach(pack),
      })));
      if (clear && i > 60) {
        clearMoments++;
        chosen ??= next;
      }
      world = next;
    }
    expect(clearMoments).toBeGreaterThan(0);
    expect(chosen).not.toBeNull();
    const serve = [{ kind: 'serve-food', food: 'kibble' }] as const;
    const today = stepWorld(chosen!, serve, ctx);
    const study = stepWorld(chosen!, serve, { ...ctx, features: { 'care.pour': 'pour' } });
    expect(study).toEqual(today);
    expect(study.bowls).toEqual({ food: 'kibble', foodLeft: 1, water: 1 });
  });
});

let engine: NullEngine | null = null;
afterEach(() => { engine?.dispose(); engine = null; });

describe('container and food geometry', () => {
  it('keeps every food portion over the bowl and the container within the checked space', () => {
    silentCanvas();
    engine = new NullEngine();
    const scene = new Scene(engine);
    const at = HOME.spots['food-bowl'];
    const pour = buildServePour(scene, at, createHomeMaterials(scene));
    for (const food of FOOD_IDS) {
      for (let i = 0; i <= 50; i++) {
        pour.show({ food, seconds: i * POUR_SECONDS / 50 });
        for (const mesh of scene.meshes.filter((mesh) => mesh.isEnabled() && mesh.name !== 'serving shadow')) {
          mesh.computeWorldMatrix(true);
          const bounds = mesh.getBoundingInfo().boundingBox;
          for (const v of bounds.vectorsWorld) {
            expect(v.x - at.x).toBeGreaterThan(POUR_SWEEP.minX);
            expect(v.x - at.x).toBeLessThan(POUR_SWEEP.maxX);
            expect(Math.abs(v.z - at.z)).toBeLessThan(POUR_SWEEP.halfZ);
            expect(v.y).toBeGreaterThanOrEqual(BOWL_INSIDE.floorY - 0.001);
            if (mesh.name.includes('serving portion')) {
              expect(Math.hypot(v.x - at.x, v.z - at.z)).toBeLessThan(BOWL_INSIDE.rimR);
            }
          }
        }
        expect(scene.getMeshByName('serving shadow')?.isEnabled()).toBe(true);
      }
      pour.show(null);
      expect(scene.meshes.every((mesh) => !mesh.isEnabled())).toBe(true);
    }
  });

  it('draws the container only through the recommended scene path and serves as soon as a dog approaches', () => {
    silentCanvas();
    engine = new NullEngine();
    const scene = new Scene(engine);
    const roster = DOG_PACKS.map(({ id }) => id);
    const original = createWorld(fakeContext(DOG_PACKS), { roster, seed: 42 });
    const clear: World = { ...original, dogs: Object.fromEntries(roster.map((id, i) => [id, {
      ...original.dogs[id], pos: { x: 0.65, z: 0.2 + i * 0.5 },
    }])) };
    const full = { ...clear, bowls: serving };
    const approaching = { ...full, dogs: { ...full.dogs, [roster[0]]: {
      ...full.dogs[roster[0]], pos: { x: -0.17, z: 0.1 },
    } } };
    const home = createHomeScene(scene, HOME, 'low', { 'care.foodLook': 'pieces', 'care.pour': 'pour' }, undefined, DOG_PACKS);
    const frame = (prev: World, curr: World, reduced: boolean) => {
      home.frameCamera([], 0.1, reduced);
      home.update({ prev, curr, alpha: 1, simTime: curr.t, gripOf: () => null });
    };
    const shadow = scene.getMeshByName('serving shadow')!;
    const food = scene.getMeshByName('kibble food pieces')!;
    frame(clear, clear, false);
    frame(clear, full, false);
    expect(shadow.isEnabled()).toBe(true);
    frame(full, approaching, false);
    expect(shadow.isEnabled()).toBe(false);
    expect(food.isEnabled()).toBe(true);
    expect(food.subMeshes[0].indexCount).toBe(food.getTotalIndices());
    frame(approaching, full, false);
    expect(shadow.isEnabled()).toBe(false);
    frame(full, clear, false);
    frame(clear, full, true);
    expect(shadow.isEnabled()).toBe(false);
    expect(food.subMeshes[0].indexCount).toBe(food.getTotalIndices());
    const ordinary = new Scene(engine);
    createHomeScene(ordinary, HOME, 'low', {}, undefined, DOG_PACKS);
    expect(ordinary.getMeshByName('serving shadow')).toBeNull();
  });
});
