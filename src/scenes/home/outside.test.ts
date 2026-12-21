import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Ray } from '@babylonjs/core/Culling/ray';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, describe, expect, it } from 'vitest';
import { blendFit, createCameraDirector, fitFarFraming, fitNearFraming, FOLLOW, panLimit, wallReach, type CameraFit } from './camera';
import { createHomeScene } from './homeScene';
import { HOME } from './layout';
import { buildOutside, GARDEN_GROUND_Y, OUTSIDE_LOOKS } from './outside';
import { PARK_PALETTE } from './palette';
import { silentCanvas } from './silentCanvas';

let engine: NullEngine | null = null;
afterEach(() => { engine?.dispose(); engine = null; });
function makeScene(): Scene {
  engine ??= new NullEngine();
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  return scene;
}

/** Rays cover the arched opening, including the edges and between the mullions. */
function opening(): Vector3[] {
  const { halfWidth, spring, sill } = HOME.window;
  const out: Vector3[] = [];
  for (let i = 0; i <= 12; i++) {
    const x = -halfWidth + i * halfWidth / 6;
    const top = spring + Math.sqrt(Math.max(0, halfWidth ** 2 - x ** 2));
    for (let j = 0; j <= 8; j++) out.push(new Vector3(x, sill + j * (top - sill) / 8, HOME.wallZ));
  }
  return out;
}

describe('the three-dimensional window garden', () => {
  it('makes distinct recipes in two frozen, untextured, vertex-coloured meshes within the phone budget', () => {
    const counts = new Set<number>();
    for (const look of OUTSIDE_LOOKS) {
      const scene = makeScene();
      const outside = buildOutside(scene, HOME.wallZ, look);
      expect(scene.meshes).toEqual([outside.garden, outside.sky]);
      const total = scene.meshes.reduce((sum, mesh) => sum + mesh.getTotalIndices() / 3, 0);
      expect(total).toBeLessThanOrEqual(4200);
      counts.add(total);
      for (const mesh of scene.meshes) {
        expect(mesh.getTotalIndices()).toBeGreaterThan(0);
        expect(mesh.isWorldMatrixFrozen).toBe(true);
        expect(mesh.isPickable).toBe(false);
        expect(mesh.receiveShadows).toBe(false);
        expect(mesh.getVerticesData(VertexBuffer.PositionKind)?.length).toBe(mesh.getTotalVertices() * 3);
        expect(mesh.getVerticesData(VertexBuffer.NormalKind)?.length).toBe(mesh.getTotalVertices() * 3);
        expect(mesh.getVerticesData(VertexBuffer.UVKind)?.length).toBe(mesh.getTotalVertices() * 2);
        expect(mesh.getVerticesData(VertexBuffer.ColorKind)?.length).toBe(mesh.getTotalVertices() * 4);
        expect(mesh.material?.getActiveTextures()).toEqual([]);
      }
      expect(outside.sky.getIndices()?.length).toBeGreaterThan(60);
    }
    expect(counts.size).toBe(3);
  });

  it('retints the same geometry through the local-clock palette and scopes every garden light', () => {
    const scene = makeScene();
    const outside = buildOutside(scene, HOME.wallZ, 'pocket-park');
    const before = [...outside.garden.getVerticesData(VertexBuffer.ColorKind)!];
    const skyBefore = [...outside.sky.getVerticesData(VertexBuffer.ColorKind)!];
    const positions = [...outside.garden.getVerticesData(VertexBuffer.PositionKind)!];
    outside.setPalette({ ...PARK_PALETTE, lawn: '#516B65', skyTop: '#263950', skyHaze: '#344A65', horizon: '#536479' }, 1);
    expect([...outside.garden.getVerticesData(VertexBuffer.ColorKind)!]).not.toEqual(before);
    expect([...outside.sky.getVerticesData(VertexBuffer.ColorKind)!]).not.toEqual(skyBefore);
    expect([...outside.garden.getVerticesData(VertexBuffer.PositionKind)!]).toEqual(positions);
    expect(scene.lights.length).toBeGreaterThan(0);
    for (const light of scene.lights) {
      expect(light.includedOnlyMeshes).toHaveLength(1);
      expect(light.includedOnlyMeshes[0]).toBe(outside.garden);
    }
  });

  it('keeps the winding park path on the ground at the landscape bend', () => {
    const scene = makeScene();
    const { garden } = buildOutside(scene, HOME.wallZ, 'pocket-park');
    const positions = garden.getVerticesData(VertexBuffer.PositionKind)!;
    const colours = garden.getVerticesData(VertexBuffer.ColorKind)!;
    const wanted = Color3.FromHexString(PARK_PALETTE.path);
    let bend = 0;
    for (let i = 0; i < garden.getTotalVertices(); i++) {
      if (Math.abs(colours[i * 4] - wanted.r) > 0.00001 || Math.abs(colours[i * 4 + 1] - wanted.g) > 0.00001
        || Math.abs(colours[i * 4 + 2] - wanted.b) > 0.00001) continue;
      const depth = HOME.wallZ - positions[i * 3 + 2];
      if (Math.abs(depth - 4) < 0.00001) bend++;
      expect(positions[i * 3 + 1]).toBeCloseTo(GARDEN_GROUND_Y + 0.01 - 0.34 * Math.max(0, depth - 4), 5);
    }
    expect(bend).toBe(2);
  });

  it('keeps the painted room by default and renders the garden only on its switch, following the same visual clock', () => {
    silentCanvas();
    const usual = makeScene();
    createHomeScene(usual, HOME, 'balanced');
    expect(usual.getMeshByName('park view')).not.toBeNull();
    expect(usual.getMeshByName('curved garden sky')).toBeNull();
    const scene = makeScene();
    let date: Date | null = new Date(2026, 11, 21, 23);
    const home = createHomeScene(scene, HOME, 'balanced', { 'home.outside': 'pocket-park', 'home.daylight': 'local-clock' }, () => date);
    const garden = scene.getMeshByName('garden-pocket-park')!;
    const night = [...garden.getVerticesData(VertexBuffer.ColorKind)!];
    expect(scene.getMeshByName('park view')).toBeNull();
    expect(scene.textures.some((texture) => texture.name === 'park view')).toBe(false);
    expect(scene.getLightByName('room fill')?.excludedMeshes).toContain(garden);
    expect(scene.getLightByName('window sun')?.excludedMeshes).toContain(garden);
    date = null;
    for (let i = 0; i < 30; i++) home.lighting.stepTime(1);
    expect([...garden.getVerticesData(VertexBuffer.ColorKind)!]).not.toEqual(night);
    const day = makeScene();
    createHomeScene(day, HOME, 'balanced', { 'home.outside': 'pocket-park' }, () => new Date(2026, 11, 21, 23));
    expect([...day.getMeshByName('garden-pocket-park')!.getVerticesData(VertexBuffer.ColorKind)!]).toEqual([...garden.getVerticesData(VertexBuffer.ColorKind)!]);
  });

  it('keeps sky or ground behind every window ray at all supported slides and elevations', () => {
    const scene = makeScene();
    const { sky, garden } = buildOutside(scene, HOME.wallZ, 'pocket-park');
    const points = opening();
    const fits: CameraFit[] = [];
    for (const aspect of [340 / 844, 360 / 844, 390 / 844, 884 / 1104, 1, 1280 / 900, 1920 / 1080, 0.35, 2.0]) {
      const near = fitNearFraming(aspect, HOME), far = fitFarFraming(aspect, HOME);
      for (const zoom of [0, 0.25, 0.5, 0.75, 1]) {
        const base = blendFit(near, far, zoom);
        const limit = panLimit(base, aspect, HOME, wallReach(far, aspect, HOME));
        for (const pan of [-limit, 0, limit]) {
          for (const lift of [0.65 - base.position.y, 0, FOLLOW.maxLift]) fits.push(blendFit(near, far, zoom, pan, lift));
        }
      }
      const director = createCameraDirector();
      const subjects = [{ x: 0.9, y: 0, z: 0.6, height: 0.5 }, { x: -0.7, y: 0, z: -0.1, height: 0.375 }];
      for (const reducedMotion of [true, false]) for (const widen of [true, false]) {
        director.snap();
        fits.push(director.step({ aspect, layout: HOME, subjects, dt: 1 / 60, reducedMotion, widen,
          hud: { topPx: 60, bottomPx: 392, heightPx: 844 } }));
      }
    }
    for (const fit of fits) {
      const from = new Vector3(fit.position.x, fit.position.y, fit.position.z);
      for (const point of points) {
        const delta = point.subtract(from);
        const distance = delta.length();
        const direction = delta.normalize();
        // Starting at the opening ignores room walls and the depth of the reveal.
        const ray = new Ray(point, direction, 60 - distance);
        const a = ray.intersectsMesh(sky, true);
        expect(a.hit).toBe(true);
        expect(a.pickedPoint!.z, JSON.stringify({ from: from.asArray(), point: point.asArray() })).toBeLessThan(HOME.wallZ);
        // A ray reaching the flat foreground ground within its four-metre span must
        // meet the landscape there; upward or more distant rays reach the curved sky.
        if (point.y + direction.y * (-4 / direction.z) <= GARDEN_GROUND_Y) {
          const b = ray.intersectsMesh(garden, true);
          expect(b.hit).toBe(true);
        }
      }
    }
    expect(points.some((p) => p.y === HOME.window.spring + HOME.window.halfWidth)).toBe(true);
  }, 30_000);
});
