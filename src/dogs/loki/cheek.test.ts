import { NodeIO, type Accessor, type Document, type Primitive } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { beforeAll, describe, expect, it } from 'vitest';
import { pack } from './pack';

/** Both coats as they were approved, before the small opening on the cheek was closed (close-cheek.mjs). */
const APPROVED = { Loki20_Coat: { vertices: 24235, triangles: 18739 }, Loki_NaturalCoat: { vertices: 28476, triangles: 23739 } } as const;
const COATS = Object.keys(APPROVED) as (keyof typeof APPROVED)[];
/**
 * Everything in the approved model but the patch: every point, weight, shape, clip, bone, picture and name.
 * Taken from the file on main at 71fe53d (model b5bdd6199068), read by the same lines as below.
 */
const APPROVED_SHA256 = '336c2bf6d4a2bfcd880cbce941e67221aee157fcd30335364bcc801e4a189ae3';
/** The points along the coat's other open edges, which stay as they are. */
const OTHER_OPEN_POINTS = 50;
/** Where the opening was, in millimetres in the bind pose: on the cheek below the eye. */
const OPENING = [-95, 276, -205] as const;
const PATCH = { triangles: 5, points: 1, tips: 3 } as const;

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

type Triple = readonly [number, number, number];
/** A coat's triangles and edges by place: points that lie in one place are one. Of the first `count` triangles, or all. */
function surface(name: string, count?: number) {
  const coat = primitive(name), position = coat.getAttribute('POSITION')!, index = coat.getIndices()!, at = place(name);
  const welded = new Map<string, number>(), first: number[] = [], point: number[] = [];
  for (let i = 0; i < position.getCount(); i++) {
    const key = position.getElement(i, []).join();
    if (!welded.has(key)) { welded.set(key, welded.size); first.push(i); }
    point.push(welded.get(key)!);
  }
  const edgeKey = (a: number, b: number) => `${Math.min(a, b)} ${Math.max(a, b)}`;
  const triangles: { own: Triple; places: Triple }[] = [], sides = new Map<string, number>(), uses = new Map<number, number[]>();
  for (let t = 0; t < (count ?? index.getCount() / 3); t++) {
    const own = [0, 1, 2].map((k) => index.getScalar(3 * t + k)) as unknown as Triple, places = own.map((i) => point[i]!) as unknown as Triple;
    triangles.push({ own, places });
    if (new Set(places).size < 3) continue;
    for (let k = 0; k < 3; k++) {
      const key = edgeKey(places[k]!, places[(k + 1) % 3]!);
      sides.set(key, (sides.get(key) ?? 0) + 1);
      uses.set(places[k]!, [...uses.get(places[k]!) ?? [], t]);
    }
  }
  const open = [...sides].filter(([, n]) => n === 1).map(([key]) => key.split(' ').map(Number) as [number, number]);
  const near = (p: number) => Math.hypot(...at(first[p]!).map((v, k) => v - OPENING[k]!)) < 15;
  return { point, triangles, sides, uses, open, near, edgeKey };
}

describe('the cheek below the eye', () => {
  it.each(COATS)('has no opening to see the clothes through in %s, and every other edge is as it was', (name) => {
    const { triangles, sides, uses, open, near, edgeKey } = surface(name);
    const here = open.filter(([a, b]) => near(a) && near(b)), others = open.filter((edge) => !here.includes(edge));
    // A tip is the far corner of one triangle that reaches over the patch. Its own two edges stay free, and
    // nothing shows there, because the patch meets the coat along the edge across from it.
    const covered = (p: number) => {
      const own = uses.get(p)!;
      if (own.length !== 1) return false;
      const [a, b] = triangles[own[0]!]!.places.filter((q) => q !== p) as [number, number];
      return sides.get(edgeKey(a, b)) === 3;
    };
    expect(here.filter((edge) => !edge.some(covered))).toEqual([]);
    expect(new Set(here.flat().filter(covered)).size).toBe(PATCH.tips);
    expect(new Set(others.flat()).size).toBe(OTHER_OPEN_POINTS);
  });

  it.each(COATS)('is closed in %s with a few small triangles that move with the head, each in a place of its own', (name) => {
    const coat = primitive(name), approved = APPROVED[name], at = place(name), { triangles } = surface(name);
    expect(triangles.length - approved.triangles).toBe(PATCH.triangles);
    const sorted = (t: { places: Triple }) => [...t.places].sort((a, b) => a - b).join();
    const earlier = new Set(triangles.slice(0, approved.triangles).map(sorted)), patch = triangles.slice(approved.triangles);
    expect(patch.filter((t) => earlier.has(sorted(t)))).toEqual([]);
    expect(new Set(patch.map(sorted)).size).toBe(PATCH.triangles);
    const added = patch.flatMap((t) => [...t.own]);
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

  it.each(COATS)('copies a point of %s from one beside the opening, and changes only where it reads the picture', (name) => {
    const coat = primitive(name), approved = APPROVED[name], before = surface(name, approved.triangles);
    const count = coat.getAttribute('POSITION')!.getCount();
    expect(count - approved.vertices).toBe(PATCH.points);
    const open = new Set(before.open.map(([a, b]) => before.edgeKey(a, b)));
    for (let i = approved.vertices; i < count; i++) {
      // The coat's own points in that place, on a triangle with an open edge there.
      const beside = new Set(before.uses.get(before.point[i]!)!.flatMap((t) => {
        const { own, places } = before.triangles[t]!, k = places.indexOf(before.point[i]!);
        return [1, 2].some((step) => open.has(before.edgeKey(places[k]!, places[(k + step) % 3]!))) ? [own[k]!] : [];
      }));
      const lists = [coat, ...coat.listTargets()].flatMap((part) => part.listSemantics().map((semantic) => [semantic, part.getAttribute(semantic)!] as const));
      expect(lists.length).toBeGreaterThan(5);
      const say = (p: number) => lists.filter(([semantic]) => semantic !== 'TEXCOORD_0').map(([semantic, list]) => `${semantic} ${list.getElement(p, []).join()}`);
      expect([...beside].map(say)).toContainEqual(say(i));
    }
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
