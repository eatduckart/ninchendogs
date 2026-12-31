/**
 * The shipped sofa (public/props/sofa.glb) as the home draws it, in a NullEngine: the file is the one
 * its receipt and SOFA_MODEL record, it fills the layout's sofa box against the left wall with its
 * seat facing the room, and the layout's seat perch matches the cushion a dog curls up on.
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Scene } from '@babylonjs/core/scene';
import { MeshoptDecoder } from 'meshoptimizer';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { HOME } from './layout';
import { homeFor } from './roomSize';
import { placeSofa, SOFA_MODEL, type Sofa } from './sofa';

// Node's types are not part of the app's typecheck (see src/audio/tracks.test.ts), so fs comes in this way.
const { readFileSync } = (
  globalThis as unknown as { process: { getBuiltinModule(id: 'node:fs'): { readFileSync(path: string): Uint8Array<ArrayBuffer> } } }
).process.getBuiltinModule('node:fs');

async function sha256(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

const REPO = new URL('../../../', import.meta.url);
const pathOf = (url: URL): string => decodeURIComponent(url.pathname).replace(/^\/(?=[A-Za-z]:)/, '');
const FILE = pathOf(new URL('public/props/sofa.glb', REPO));
const seat = HOME.perches?.find((p) => p.spot === 'sofa');

/** The shipped file with its meshopt compression decoded, as the browser's decoder would. */
async function decoded(): Promise<Uint8Array> {
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const document = await io.read(FILE);
  for (const extension of document.getRoot().listExtensionsUsed()) {
    if (extension.extensionName === 'EXT_meshopt_compression') extension.dispose();
  }
  return io.writeBinary(document);
}

let engine: NullEngine;
let sofa: Sofa;
/** The highest drawn surface over (x, z), or null where nothing of the sofa is. */
let topAt: (x: number, z: number) => number | null;

beforeAll(async () => {
  engine = new NullEngine();
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  sofa = await placeSofa(scene, await decoded(), new AbortController().signal, { add: () => undefined, remove: () => undefined }, HOME.sofa);
  const triangles: Vector3[][] = [];
  for (const mesh of sofa.meshes) {
    const positions = mesh.getVerticesData(VertexBuffer.PositionKind);
    const indices = mesh.getIndices();
    if (!positions || !indices) continue;
    const world = mesh.getWorldMatrix();
    const v = Array.from({ length: positions.length / 3 }, (_, i) =>
      Vector3.TransformCoordinates(new Vector3(positions[3 * i], positions[3 * i + 1], positions[3 * i + 2]), world));
    for (let i = 0; i < indices.length; i += 3) triangles.push([v[indices[i]], v[indices[i + 1]], v[indices[i + 2]]]);
  }
  topAt = (x, z) => {
    let best: number | null = null;
    for (const [a, b, c] of triangles) {
      const d = (b.z - c.z) * (a.x - c.x) + (c.x - b.x) * (a.z - c.z);
      if (Math.abs(d) < 1e-12) continue;
      const u = ((b.z - c.z) * (x - c.x) + (c.x - b.x) * (z - c.z)) / d;
      const w = ((c.z - a.z) * (x - c.x) + (a.x - c.x) * (z - c.z)) / d;
      if (u < 0 || w < 0 || u + w > 1) continue;
      const y = u * a.y + w * b.y + (1 - u - w) * c.y;
      best = best === null ? y : Math.max(best, y);
    }
    return best;
  };
}, 60_000);

afterAll(() => engine?.dispose());

describe('the sofa', () => {
  it('ships the file its receipt and SOFA_MODEL record', async () => {
    const bytes = readFileSync(FILE);
    const sha = await sha256(bytes);
    expect(sha).toBe(SOFA_MODEL.sha256);
    expect(bytes.byteLength).toBe(SOFA_MODEL.bytes);
    expect(SOFA_MODEL.url).toContain(`v=${sha.slice(0, 12)}`);
    const receipt = JSON.parse(new TextDecoder().decode(readFileSync(pathOf(new URL('public/props/RECEIPT.json', REPO))))) as { files: { path: string; sha256: string; bytes: number }[] };
    expect(receipt.files.find((f) => f.path === 'sofa.glb')).toMatchObject({ sha256: sha, bytes: bytes.byteLength });
  });

  it('keeps the fitted sofa by the left wall and the same seat under its spot in the wider room', async () => {
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    try {
      const wide = homeFor({ 'home.room': 'wider' });
      const placed = await placeSofa(scene, await decoded(), new AbortController().signal, { add: () => undefined, remove: () => undefined }, wide.sofa);
      const gap = placed.min.x + wide.roomHalfWidth;
      expect(gap).toBeGreaterThanOrEqual(0);
      expect(gap).toBeLessThan(0.05);
      expect(placed.max.x - sofa.max.x).toBeCloseTo(-0.3, 5);
      expect(wide.spots.sofa.x - placed.min.x).toBeCloseTo(HOME.spots.sofa.x - sofa.min.x, 5);
      expect(placed.max.z).toBeCloseTo(sofa.max.z, 5);
    } finally {
      scene.dispose();
    }
  });

  it('fills the sofa box against the left wall', () => {
    expect(sofa.min.x).toBeCloseTo(HOME.sofa.centre.x - HOME.sofa.depth / 2, 2);
    expect(sofa.max.x).toBeCloseTo(HOME.sofa.centre.x + HOME.sofa.depth / 2, 2);
    expect(sofa.min.z).toBeCloseTo(HOME.sofa.centre.z - HOME.sofa.length / 2, 2);
    expect(sofa.max.z).toBeCloseTo(HOME.sofa.centre.z + HOME.sofa.length / 2, 2);
    expect(sofa.min.y).toBeCloseTo(0, 2);
    expect(sofa.max.y).toBeCloseTo(HOME.sofa.height, 2);
  });

  it('faces the room: its back rises along the wall, its seat is low toward the room', () => {
    const z = HOME.spots.sofa.z;
    expect(topAt(HOME.sofa.centre.x - HOME.sofa.depth / 2 + 0.08, z) ?? 0).toBeGreaterThan(0.55);
    expect(topAt(HOME.sofa.centre.x + HOME.sofa.depth / 2 - 0.08, z) ?? 1).toBeLessThan(0.4);
  });

  it('has its seat cushion where the layout puts the perch, at the perch height', () => {
    expect(seat).toBeDefined();
    if (!seat) return;
    const spot = HOME.spots.sofa;
    const cushion = topAt(spot.x, spot.z);
    expect(cushion).not.toBeNull();
    expect(Math.abs((cushion ?? 0) - seat.height)).toBeLessThan(0.025);
    // Around the spot, a curled dog's footprint is cushion, not arm or pillow.
    for (const [dx, dz] of [[0.08, 0], [-0.08, 0], [0, 0.12], [0, -0.12]]) {
      const y = topAt(spot.x + dx, spot.z + dz);
      expect(y, `${dx}, ${dz}`).not.toBeNull();
      expect(Math.abs((y ?? 0) - seat.height), `${dx}, ${dz}`).toBeLessThan(0.05);
    }
  });
});
