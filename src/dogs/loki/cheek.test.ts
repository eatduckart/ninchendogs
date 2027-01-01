import { NodeIO, type Accessor, type Document, type Primitive } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { beforeAll, describe, expect, it } from 'vitest';
import { pack } from './pack';

/** Both coats as they were approved, before the small opening on the cheek was closed (close-cheek.mjs). */
const APPROVED = { Loki20_Coat: { vertices: 24235, triangles: 18739 }, Loki_NaturalCoat: { vertices: 28476, triangles: 23739 } } as const;
const COATS = Object.keys(APPROVED) as (keyof typeof APPROVED)[];
/** Everything in the approved model but the patch: every point, weight, shape, clip, bone, picture and name. */
const APPROVED_SHA256 = '336c2bf6d4a2bfcd880cbce941e67221aee157fcd30335364bcc801e4a189ae3';
/** The points along the coat's other open edges, which stay as they are. */
const OTHER_OPEN_POINTS = 50;
/** Where the opening was, in millimetres in the bind pose: on the cheek below the eye. */
const OPENING = [-95, 276, -205] as const;

let document: Document;
beforeAll(async () => {
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  document = await io.read('public' + pack.model.url.split('?')[0]);
});

const nodeOf = (name: string) => document.getRoot().listNodes().find((node) => node.getName() === name)!;
const primitive = (name: string): Primitive => nodeOf(name).getMesh()!.listPrimitives()[0]!;

/** Millimetres in the bind pose. The whole cheek follows the head bone. */
function place(name: string): (i: number) => number[] {
  const skin = nodeOf(name).getSkin()!, head = skin.listJoints().findIndex((joint) => joint.getName() === 'head');
  const bone = skin.listJoints()[head]!.getWorldMatrix(), inverse = skin.getInverseBindMatrices()!.getElement(head, []), position = primitive(name).getAttribute('POSITION')!;
  const by = (m: readonly number[], [x, y, z]: readonly number[]) => [0, 1, 2].map((i) => m[i]! * x! + m[4 + i]! * y! + m[8 + i]! * z! + m[12 + i]!);
  return (i) => by(bone, by(inverse, position.getElement(i, []))).map((v) => v * 1000);
}

/** The open rings of a coat: edges with a triangle on one side only. Points that lie in one place are one point. */
function openRings(name: string): number[][][] {
  const coat = primitive(name), position = coat.getAttribute('POSITION')!, index = coat.getIndices()!, at = place(name);
  const welded = new Map<string, number>(), first: number[] = [], point: number[] = [];
  for (let i = 0; i < position.getCount(); i++) {
    const key = position.getElement(i, []).join();
    if (!welded.has(key)) { welded.set(key, welded.size); first.push(i); }
    point.push(welded.get(key)!);
  }
  const edges = new Map<string, number>();
  for (let i = 0; i < index.getCount(); i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => point[index.getScalar(i + k)]!) as [number, number, number];
    if (a === b || b === c || c === a) continue;
    for (const [from, to] of [[a, b], [b, c], [c, a]] as const) {
      const key = `${Math.min(from, to)} ${Math.max(from, to)}`;
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
  }
  const next = new Map<number, number[]>();
  for (const [key, count] of edges) if (count === 1) {
    const [a, b] = key.split(' ').map(Number) as [number, number];
    next.set(a, [...next.get(a) ?? [], b]);
    next.set(b, [...next.get(b) ?? [], a]);
  }
  const seen = new Set<number>(), rings: number[][][] = [];
  for (const start of next.keys()) {
    if (seen.has(start)) continue;
    const ring = [start];
    seen.add(start);
    for (const p of ring) for (const q of next.get(p)!) if (!seen.has(q)) { seen.add(q); ring.push(q); }
    rings.push(ring.map((p) => at(first[p]!)));
  }
  return rings;
}

describe('the cheek below the eye', () => {
  it.each(COATS)('has no opening to see the clothes through in %s, and every other edge is as it was', (name) => {
    const rings = openRings(name);
    const near = rings.filter((ring) => ring.some((p) => Math.hypot(...p.map((v, i) => v - OPENING[i]!)) < 15));
    expect(near).toEqual([]);
    expect(rings.reduce((sum, ring) => sum + ring.length, 0)).toBe(OTHER_OPEN_POINTS);
  });

  it.each(COATS)('is closed in %s with a few small triangles that move with the head and lie in the fold', (name) => {
    const coat = primitive(name), index = coat.getIndices()!, approved = APPROVED[name], at = place(name);
    expect(index.getCount() / 3 - approved.triangles).toBe(8);
    const added = Array.from({ length: 24 }, (_, i) => index.getScalar(3 * approved.triangles + i));
    const joints = nodeOf(name).getSkin()!.listJoints();
    for (const i of added) {
      expect(Math.hypot(...at(i).map((v, k) => v - OPENING[k]!))).toBeLessThan(12);
      const weights = coat.getAttribute('WEIGHTS_0')!.getElement(i, []);
      coat.getAttribute('JOINTS_0')!.getElement(i, []).forEach((joint, k) => { if (weights[k]) expect(joints[joint]!.getName()).toBe('head'); });
    }
    // One piece of the coat picture, so that nothing dark is stretched across.
    const uv = added.map((i) => coat.getAttribute('TEXCOORD_0')!.getElement(i, []));
    for (const axis of [0, 1]) expect(Math.max(...uv.map((p) => p[axis]!)) - Math.min(...uv.map((p) => p[axis]!))).toBeLessThan(0.02);
  });

  it('leaves everything else exactly as approved', async () => {
    const pieces: BlobPart[] = [], root = document.getRoot();
    const say = (...parts: unknown[]) => pieces.push(JSON.stringify(parts) + '\n');
    const numbers = (accessor: Accessor | null, count = accessor?.getCount() ?? 0) => {
      if (!accessor) return;
      const all = accessor.getArray()!, used = all.slice(0, count * accessor.getElementSize());
      say(accessor.getType(), accessor.getComponentType(), accessor.getNormalized(), count);
      pieces.push(new Uint8Array(used.buffer as ArrayBuffer, used.byteOffset, used.byteLength));
    };
    for (const node of root.listNodes()) {
      say(node.getName(), node.getMatrix(), node.getMesh()?.getName(), node.getSkin()?.getName(), node.listChildren().map((child) => child.getName()));
      const approved = APPROVED[node.getName() as keyof typeof APPROVED] as { vertices: number; triangles: number } | undefined;
      for (const part of node.getMesh()?.listPrimitives() ?? []) {
        say(part.getMaterial()?.getName(), part.listSemantics());
        numbers(part.getIndices(), approved && 3 * approved.triangles);
        for (const semantic of part.listSemantics()) numbers(part.getAttribute(semantic), approved?.vertices);
        for (const target of part.listTargets()) {
          say(target.getName(), target.listSemantics());
          for (const semantic of target.listSemantics()) numbers(target.getAttribute(semantic), approved?.vertices);
        }
      }
    }
    for (const skin of root.listSkins()) { say(skin.getName(), skin.listJoints().map((joint) => joint.getName())); numbers(skin.getInverseBindMatrices()); }
    for (const clip of root.listAnimations()) {
      say(clip.getName());
      for (const channel of clip.listChannels()) {
        const sampler = channel.getSampler()!;
        say(channel.getTargetNode()?.getName(), channel.getTargetPath(), sampler.getInterpolation());
        numbers(sampler.getInput());
        numbers(sampler.getOutput());
      }
    }
    for (const material of root.listMaterials()) say(material.getName(), material.getBaseColorFactor(), material.getAlphaMode(), material.getDoubleSided(), material.getBaseColorTexture()?.getName());
    for (const texture of root.listTextures()) pieces.push(texture.getImage()! as Uint8Array<ArrayBuffer>);
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', await new Blob(pieces).arrayBuffer()));
    expect(Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('')).toBe(APPROVED_SHA256);
  });
});
