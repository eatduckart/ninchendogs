/**
 * Every dog pack against the model it ships and against the gentle content rules that bind
 * every dog alike: required actions bound, real clips with true durations, honest tags and no
 * banned ones, exactly the allowed moods (shy and mischievous kept gentle), bones, morphs and
 * wardrobe parts that exist, signs of life (a blink shape, and a breath shape or a chest bone to
 * breathe through), habits it fits, and the exact files the pack names (model and identity mark).
 * The phone budget fails a player's dog above it or above its recorded allowance; for a dev-only
 * test dog it only warns.
 */
import { type Document, NodeIO, Primitive } from '@gltf-transform/core';
import { ALL_EXTENSIONS, type Transform as TextureTransform } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  checkPackClips,
  checkTasksAndReceipts,
  loadDeniedActions,
  type PackRecipeClips,
} from '../../scripts/assets/meshy/denylist.mjs';
import meshyDogs from '../../scripts/assets/meshy/dogs.json';
import meshyReceipts from '../../assets-source/meshy/RECEIPTS.json';
import meshyTasks from '../../assets-source/meshy/tasks.json';
import { WANT_IDS } from '../game/ids';
import { isDogKey, isOutfitChoice } from '../save/schema';
import { HOME } from '../scenes/home/layout';
import { PROP_SHAPES } from '../scenes/home/props';
import { MOUTH_REACH } from '../sim/fetch';
import { WANT_CAP } from '../sim/types';
import { en } from '../strings/en';
import { DOG_PACKS, devPacks } from './registry';
import {
  type ActionBinding, BANNED_TAGS, CONTENT_TAGS, type ClipRef, type DogPack, fitsHabit, HABIT_IDS, HABIT_SOUNDS, LATER_HABIT_IDS,
  MOOD_IDS, type MoodPose, type OutfitRender, PHONE_BUDGET, REQUIRED_ACTIONS, resolveAction,
} from './types';

/** What src/dogs/<id>/mark.receipt.json records about the shipped mark. */
interface MarkReceipt {
  readonly file: string;
  readonly sha256: string;
  readonly bytes: number;
  readonly width: number;
  readonly height: number;
  readonly source: { readonly sha256: string };
}
const RECEIPTS = import.meta.glob<MarkReceipt>('./*/mark.receipt.json', { eager: true, import: 'default' });
/** Each pack's own source, to check what it takes from its receipt. */
const PACK_SOURCES = import.meta.glob<string>('./*/pack.ts', { eager: true, query: '?raw', import: 'default' });
/** Each model's build recipe; records clip selection, any clip-origin links, and the pickup/drop hold. */
interface DogRecipe extends PackRecipeClips {
  readonly grip?: { readonly fps: number; readonly hold: readonly [number, number] };
}
const RECIPES = import.meta.glob<DogRecipe>(
  '../../assets-source/dogs/*/recipe.json', { eager: true, import: 'default' },
);
/** Identity marks are 512 px square. */
const MARK_PX = 512;

/** Size and alpha from a WebP header (extended, or simple lossless); null for anything else. */
function webpInfo(bytes: Uint8Array): { width: number; height: number; alpha: boolean } | null {
  const ascii = (at: number, n: number) => String.fromCharCode(...bytes.subarray(at, at + n));
  if (bytes.length < 30 || ascii(0, 4) !== 'RIFF' || ascii(8, 4) !== 'WEBP') return null;
  const u24 = (at: number) => bytes[at]! | (bytes[at + 1]! << 8) | (bytes[at + 2]! << 16);
  if (ascii(12, 4) === 'VP8X') return { width: u24(24) + 1, height: u24(27) + 1, alpha: (bytes[20]! & 0x10) !== 0 };
  if (ascii(12, 4) === 'VP8L' && bytes[20] === 0x2f) {
    const bits = (bytes[21]! | (bytes[22]! << 8) | (bytes[23]! << 16) | (bytes[24]! << 24)) >>> 0;
    return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1, alpha: ((bits >>> 28) & 1) === 1 };
  }
  return null;
}

/** Extensions the engine imports a loader for. Anything else must be dropped by the optimiser. */
const SUPPORTED_EXTENSIONS = new Set([
  'KHR_mesh_quantization', 'KHR_texture_transform', 'KHR_materials_specular',
  'EXT_texture_webp', 'EXT_meshopt_compression', 'KHR_materials_emissive_strength',
]);
/** How far an allowance may sit above what its model needs before it must be lowered. */
const ALLOWANCE_SLACK = 1.01;
const DURATION_TOLERANCE_S = 0.02;
/** One floor for every dog, so no tail ever reads as tucked (stricter than the type's -0.5). */
const TAIL_FLOOR = -0.3;

const REPO = new URL('../../', import.meta.url);
/** A filesystem path from a file: URL (a Windows drive path loses its leading slash). */
const pathOf = (url: URL): string => decodeURIComponent(url.pathname).replace(/^\/(?=[A-Za-z]:)/, '');

class ModelFiles extends NodeIO {
  /** The file's raw bytes, for hashing; NodeIO already knows how to read local files. */
  bytes(path: string): Promise<Uint8Array<ArrayBuffer>> {
    return this.readURI(path, 'view');
  }
}

interface Model {
  readonly bytes: Uint8Array<ArrayBuffer>;
  readonly document: Document;
  readonly extensionsUsed: readonly string[];
  readonly clipSeconds: ReadonlyMap<string, number>;
  readonly nodes: ReadonlySet<string>;
  readonly joints: ReadonlySet<string>;
  readonly morphTargets: ReadonlySet<string>;
  /** Largest position change each morph target name makes on any mesh. */
  readonly morphReach: ReadonlyMap<string, number>;
}

function morphReach(document: Document): Map<string, number> {
  const reach = new Map<string, number>();
  for (const mesh of document.getRoot().listMeshes()) {
    for (const target of mesh.listPrimitives().flatMap((prim) => prim.listTargets())) {
      const deltas = target.getAttribute('POSITION');
      let largest = 0;
      const element: number[] = [];
      for (let i = 0; i < (deltas?.getCount() ?? 0); i++) largest = Math.max(largest, ...deltas!.getElement(i, element).map(Math.abs));
      reach.set(target.getName(), Math.max(reach.get(target.getName()) ?? 0, largest));
    }
  }
  return reach;
}

async function loadModel(pack: DogPack): Promise<Model> {
  await MeshoptDecoder.ready;
  const io = new ModelFiles().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const bytes = await io.bytes(pathOf(new URL(`public${pack.model.url.split('?')[0]}`, REPO)));
  const document = await io.readBinary(bytes);
  const { json } = await io.binaryToJSON(bytes);
  const root = document.getRoot();
  const clipSeconds = new Map(root.listAnimations().map((animation) => {
    const inputs = animation.listSamplers().map((sampler) => sampler.getInput());
    const start = Math.min(...inputs.map((input) => input?.getMin([])[0] ?? 0));
    const end = Math.max(...inputs.map((input) => input?.getMax([])[0] ?? 0));
    return [animation.getName(), end - start] as const;
  }));
  return {
    bytes,
    document,
    extensionsUsed: json.extensionsUsed ?? [],
    clipSeconds,
    nodes: new Set(root.listNodes().map((node) => node.getName())),
    joints: new Set(root.listSkins().flatMap((skin) => skin.listJoints().map((joint) => joint.getName()))),
    morphTargets: new Set(root.listMeshes().flatMap((mesh) =>
      mesh.listPrimitives().flatMap((prim) => prim.listTargets().map((target) => target.getName())))),
    morphReach: morphReach(document),
  };
}

async function sha256Hex(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return [...digest].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function nodeTriangles(document: Document): Map<string, number> {
  const triangles = new Map<string, number>();
  for (const node of document.getRoot().listNodes()) {
    const count = (node.getMesh()?.listPrimitives() ?? [])
      .filter((prim) => prim.getMode() === Primitive.Mode.TRIANGLES)
      .reduce((sum, prim) => sum + (prim.getIndices() ?? prim.getAttribute('POSITION'))!.getCount() / 3, 0);
    if (count > 0) triangles.set(node.getName(), (triangles.get(node.getName()) ?? 0) + count);
  }
  return triangles;
}

const clipsOf = (binding: ActionBinding): readonly ClipRef[] =>
  binding.kind === 'posture' ? [binding.enter, binding.hold, binding.exit] : [binding.clip];

const bindingsOf = (pack: DogPack) =>
  Object.entries(pack.actions).filter((entry): entry is [string, ActionBinding] => entry[1] !== undefined);

const RENDER_KEYS: readonly (keyof OutfitRender)[] = ['garments', 'show', 'hide', 'palette'];

/** Typed by the contract; this also catches stray keys and malformed values in pack data. */
function renderProblems(render: OutfitRender, outfit: string): string[] {
  const problems = Object.keys(render).filter((key) => !(RENDER_KEYS as readonly string[]).includes(key))
    .map((key) => `${outfit}: unknown render key ${key}`);
  const { palette } = render;
  if (palette && (typeof palette.material !== 'string' || !Number.isFinite(palette.uOffset) || !Number.isFinite(palette.uScale))) {
    problems.push(`${outfit}: palette needs a material name, uOffset and uScale`);
  }
  return problems;
}

const renderNodes = (render: OutfitRender): readonly string[] =>
  [...(render.garments ?? []), ...(render.show ?? []), ...(render.hide ?? [])];

/** Most triangles drawn at once: outfits hide whole meshes, so count the fullest outfit. */
function visibleTriangles(pack: DogPack, model: Model): number {
  const triangles = nodeTriangles(model.document);
  const total = [...triangles.values()].reduce((sum, n) => sum + n, 0);
  if (pack.outfits.length === 0) return total;
  return Math.max(...pack.outfits.map((outfit) => {
    const hidden = outfit.render.hide ?? [];
    return total - hidden.reduce((sum, name) => sum + (triangles.get(name) ?? 0), 0);
  }));
}

const PACKS = devPacks().map((pack) => [pack.id, pack] as const);

describe('dog roster', () => {
  it('includes a development example of a drink fit', () => {
    expect(devPacks().some((pack) => !DOG_PACKS.includes(pack) && pack.drink !== undefined)).toBe(true);
  });

  it('gives every dog its own id and name', () => {
    const packs = devPacks();
    expect(new Set(packs.map((p) => p.id)).size).toBe(packs.length);
    expect(new Set(packs.map((p) => p.name)).size).toBe(packs.length);
    for (const pack of packs) {
      expect(pack.id).toMatch(/^[a-z][a-z0-9-]*$/);
      expect(pack.name.trim()).not.toBe('');
    }
  });
});

const library = { libraryActions: meshyDogs.libraryActions, receipts: meshyReceipts };

describe('Meshy clip origins', () => {
  it('checks every configured action, planned clip and receipt', () => {
    expect(checkTasksAndReceipts({ ...library, tasks: meshyTasks })).toEqual([]);
  });

  it('checks IDs even when the binding and file both have neutral names', () => {
    const clip = 'gentle_hop';
    const path = 'sample/clips/hop.glb';
    for (const id of loadDeniedActions().ids) {
      const problems = checkPackClips({
        packId: 'sample', rig: 'meshy-quadruped-v1', boundClips: [clip], modelClips: [clip],
        recipe: { clips: [clip], clipSources: { [clip]: { kind: 'meshy', actionId: id, receipt: path } } },
        libraryActions: [{ id, name: 'Hop', action: 'meshy_hop' }],
        receipts: { files: [{ dog: 'sample', kind: 'clip', path, actionId: id, sha256: 'a'.repeat(64) }] },
      });
      expect(problems, `action ${id}`).toEqual([expect.stringMatching(/excluded/)]);
    }
  });
});

describe.each(PACKS)('%s pack', (_id, pack) => {
  let model: Model;
  beforeAll(async () => {
    model = await loadModel(pack);
  });

  it('ships exactly the model it names', async () => {
    expect(pack.model.bytes).toBe(model.bytes.byteLength);
    expect(pack.model.sha256).toBe(await sha256Hex(model.bytes));
    expect(pack.model.url).toBe(`/dogs/${pack.id}/model.glb?v=${pack.model.sha256.slice(0, 12)}`);
    const triangles = [...nodeTriangles(model.document).values()].reduce((sum, n) => sum + n, 0);
    expect(pack.model.triangles).toBe(triangles);
  });

  it('uses only glTF extensions the engine can load', () => {
    expect(model.extensionsUsed.filter((name) => !SUPPORTED_EXTENSIONS.has(name))).toEqual([]);
  });

  it('binds every required action directly', () => {
    expect(REQUIRED_ACTIONS.filter((action) => !pack.actions[action])).toEqual([]);
  });

  it('binds only clips that exist, with their true durations', () => {
    const problems: string[] = [];
    for (const [action, binding] of bindingsOf(pack)) {
      for (const ref of clipsOf(binding)) {
        const actual = model.clipSeconds.get(ref.clip);
        if (actual === undefined) problems.push(`${action}: no clip named "${ref.clip}"`);
        else if (Math.abs(actual - ref.seconds) > DURATION_TOLERANCE_S) {
          problems.push(`${action}: "${ref.clip}" lasts ${actual.toFixed(3)} s, the pack says ${ref.seconds} s`);
        }
      }
    }
    expect(problems).toEqual([]);
  });

  it('tags every binding honestly and never with a banned tag', () => {
    const problems: string[] = [];
    for (const [action, binding] of bindingsOf(pack)) {
      if (binding.tags.length === 0) problems.push(`${action}: no content tags`);
      for (const tag of binding.tags) {
        if ((BANNED_TAGS as readonly string[]).includes(tag)) problems.push(`${action}: banned tag "${tag}"`);
        else if (!(CONTENT_TAGS as readonly string[]).includes(tag)) problems.push(`${action}: unknown tag "${tag}"`);
      }
    }
    expect(problems).toEqual([]);
  });

  it('keeps every clip clear of excluded Meshy actions and links renamed Meshy bindings to their source receipt', () => {
    const boundClips = bindingsOf(pack).flatMap(([, binding]) => clipsOf(binding).map((ref) => ref.clip));
    const recipe = RECIPES[`../../assets-source/dogs/${pack.id}/recipe.json`];
    const problems = checkPackClips({
      packId: pack.id,
      rig: pack.model.rig,
      boundClips,
      modelClips: [...model.clipSeconds.keys()],
      recipe,
      ...library,
    });
    expect(problems).toEqual([]);
  });

  it('travels at measured speeds', () => {
    for (const [, binding] of bindingsOf(pack)) {
      if (binding.kind === 'loop' && binding.metresPerSecond !== undefined) expect(binding.metresPerSecond).toBeGreaterThan(0);
    }
    expect(pack.walkSpeed).toBeGreaterThan(0);
    expect(pack.radius).toBeGreaterThan(0);
    expect(pack.model.heightM).toBeGreaterThan(0);
    expect(Number.isFinite(pack.model.visualYaw)).toBe(true);
  });

  it('keeps room for the body from the centre back to the tail', () => {
    const { rearM, halfWidthM } = pack.body;
    expect(Number.isFinite(rearM) && Number.isFinite(halfWidthM)).toBe(true);
    expect(halfWidthM).toBeGreaterThanOrEqual(pack.radius / 2);
    expect(rearM).toBeGreaterThanOrEqual(Math.max(pack.radius, halfWidthM));
  });

  it('has a gentle pose for exactly the allowed moods', () => {
    expect(Object.keys(pack.moods).sort()).toEqual([...MOOD_IDS].sort());
    const problems: string[] = [];
    const within = (mood: string, key: string, value: number | undefined, min: number, max: number) => {
      if (value !== undefined && !(value >= min && value <= max)) problems.push(`${mood}.${key} = ${value}, outside ${min}..${max}`);
    };
    for (const [mood, pose] of Object.entries(pack.moods)) {
      within(mood, 'earLift', pose.earLift, -1, 1);
      within(mood, 'headTilt', pose.headTilt, -1, 1);
      within(mood, 'headPitch', pose.headPitch, -1, 1);
      within(mood, 'tailHeight', pose.tailHeight, TAIL_FLOOR, 1);
      within(mood, 'tailWag', pose.tailWag, 0, 1);
      // Eyes may grow heavy, never shut, and breathing and blinking always go on.
      within(mood, 'lidClose', pose.lidClose, 0, 0.75);
      within(mood, 'blinkRate', pose.blinkRate, 0.25, 3);
      within(mood, 'breathRate', pose.breathRate, 0.25, 3);
      // A little bounce at most.
      within(mood, 'bounce', pose.bounce, 0, 0.5);
      if (pose.lidClose !== undefined && mood !== 'sleepy') problems.push(`${mood}: only sleepy lowers the lids`);
    }
    expect(problems).toEqual([]);
  });

  it('keeps shy gently reserved and mischievous bright', () => {
    const problems: string[] = [];
    const within = (mood: string, key: keyof MoodPose, value: number | undefined, min: number, max: number) => {
      if (!(value !== undefined && value >= min && value <= max)) problems.push(`${mood}.${key} = ${value}, wanted ${min}..${max}`);
    };
    const { shy, mischievous } = pack.moods;
    // Ears eased back a little (never pinned), head a touch low (never hung), tail level or higher
    // with a small wag, eyes and breath as usual: watching from a little way off, never cowering.
    within('shy', 'earLift', shy.earLift, -0.35, 0);
    within('shy', 'headPitch', shy.headPitch, -0.2, 0);
    within('shy', 'tailHeight', shy.tailHeight, 0, 0.3);
    within('shy', 'tailWag', shy.tailWag, 0.05, 0.4);
    within('shy', 'blinkRate', shy.blinkRate ?? 1, 0.8, 1.2);
    within('shy', 'breathRate', shy.breathRate ?? 1, 0.9, 1.1);
    within('shy', 'bounce', shy.bounce ?? 0, 0, 0);
    // Ears up, a quick tilt either way, a little bounce, tail going.
    within('mischievous', 'earLift', mischievous.earLift, 0.3, 1);
    within('mischievous', 'headTilt', Math.abs(mischievous.headTilt ?? 0), 0.15, 0.6);
    within('mischievous', 'bounce', mischievous.bounce, 0.05, 0.5);
    within('mischievous', 'tailWag', mischievous.tailWag, 0.3, 1);
    expect(problems).toEqual([]);
  });

  it('declares only habits it fits, each once, with the sounds and gestures they need', () => {
    const problems: string[] = [];
    const seen = new Set<string>();
    for (const habit of pack.habits ?? []) {
      const kind = habit.kind;
      if (!(HABIT_IDS as readonly string[]).includes(kind)) problems.push(`unknown habit ${kind}`);
      if (seen.has(kind)) problems.push(`${kind} is listed twice`);
      seen.add(kind);
      const later = (LATER_HABIT_IDS as readonly string[]).includes(kind);
      if (later !== ('arrivesWith' in habit)) problems.push(`${kind}: only a habit kept for later names what it arrives with`);
      if (later) continue;
      if (!fitsHabit(pack.personality, kind)) problems.push(`${kind}: the personality is outside its trait bounds`);
      for (const sound of HABIT_SOUNDS[kind] ?? []) if (!pack.sounds[sound]) problems.push(`${kind}: no cue for its ${sound} sound`);
      if (habit.kind === 'attention-bark' && !pack.actions[habit.gesture]) problems.push(`${kind}: gesture ${habit.gesture} is not bound`);
    }
    expect(problems).toEqual([]);
  });

  it('shows the identity mark it ships, exactly as its receipt records', async () => {
    if (DOG_PACKS.includes(pack)) expect(pack.mark, 'every dog players meet has an identity mark').toBeDefined();
    const mark = pack.mark;
    if (!mark) return;
    const receipt = RECEIPTS[`./${pack.id}/mark.receipt.json`];
    expect(receipt, `src/dogs/${pack.id}/mark.receipt.json`).toBeDefined();
    expect(receipt!.file).toBe(`public/dogs/${pack.id}/mark.webp`);
    expect(mark.url).toBe(`/dogs/${pack.id}/mark.webp?v=${receipt!.sha256.slice(0, 12)}`);
    // Decorative wherever it shows (the name is always beside it): a mark carries no alt text of its own.
    expect(Object.keys(mark).sort()).toEqual(['url']);
    const bytes = await new ModelFiles().bytes(pathOf(new URL(`public${mark.url.split('?')[0]}`, REPO)));
    expect(bytes.byteLength).toBe(receipt!.bytes);
    expect(await sha256Hex(bytes)).toBe(receipt!.sha256);
    expect(receipt!.source.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(webpInfo(bytes)).toEqual({ width: MARK_PX, height: MARK_PX, alpha: true });
    expect([receipt!.width, receipt!.height]).toEqual([MARK_PX, MARK_PX]);
    // Only the hash is read from the receipt (a named import), so its gate notes, source paths and
    // steps stay in the repository and never reach the shipped bundle.
    const source = PACK_SOURCES[`./${pack.id}/pack.ts`] ?? '';
    const imports = source.split('\n').filter((line) => line.includes('mark.receipt.json') && line.trimStart().startsWith('import'));
    expect(imports).toEqual(["import { sha256 as markSha256 } from './mark.receipt.json';"]);
  });

  it('names bones and morph targets its model has', () => {
    const { bones, morphs } = pack;
    const joints = [bones.root, bones.neck, bones.head, bones.jaw, bones.earL, bones.earR, ...(bones.tail ?? [])]
      .filter((name): name is string => name !== undefined);
    const missing = [
      ...joints.filter((name) => !model.joints.has(name)).map((name) => `joint ${name}`),
      ...[bones.carrySocket].filter((name) => name !== undefined && !model.nodes.has(name)).map((name) => `node ${name}`),
      ...[...(morphs.blink ?? []), morphs.breath, ...(morphs.lids ?? [])]
        .filter((name): name is string => name !== undefined && !model.morphTargets.has(name))
        .map((name) => `morph target ${name}`),
    ];
    expect(missing).toEqual([]);
  });

  it('keeps signs of life: a blink shape, and breath from a shape or the chest bone', () => {
    // Every still, paused or reduced-motion view keeps breathing and blinking (guardrail 3).
    expect((pack.morphs.blink ?? []).filter((name) => model.morphTargets.has(name)).length).toBeGreaterThan(0);
    if (pack.morphs.breath === undefined) {
      const neck = model.document.getRoot().listNodes().find((node) => node.getName() === pack.bones.neck);
      const chest = neck?.getParentNode();
      expect(chest && model.joints.has(chest.getName()), 'the neck hangs from a bone the chest can breathe through').toBe(true);
    }
  });

  it('moves the mesh with every morph its pack names', () => {
    // An empty morph target would hide the blink, lid or breath it exists for. (Clip-driven
    // morphs are checked mesh by mesh against the source model when the optimiser builds it.)
    const named = [...(pack.morphs.blink ?? []), pack.morphs.breath, ...(pack.morphs.lids ?? [])]
      .filter((name): name is string => name !== undefined);
    expect(named.filter((name) => !((model.morphReach.get(name) ?? 0) > 0))).toEqual([]);
  });

  it('dresses only in wardrobe parts its model has', () => {
    const problems: string[] = [];
    const ids = new Set<string>();
    const monthOwner = new Map<number, string>();
    for (const outfit of pack.outfits) {
      if (ids.has(outfit.id)) problems.push(`outfit ${outfit.id} is listed twice`);
      ids.add(outfit.id);
      if (outfit.id === 'seasonal') problems.push('"seasonal" is a choice, not an outfit');
      if (!/^outfit\.[a-z-]+$/.test(outfit.labelKey)) problems.push(`${outfit.id}: label key ${outfit.labelKey} is not an outfit string`);
      for (const month of outfit.months ?? []) {
        if (!Number.isInteger(month) || month < 1 || month > 12) problems.push(`${outfit.id}: month ${month}`);
        else if (monthOwner.has(month)) problems.push(`month ${month} belongs to ${monthOwner.get(month)} and ${outfit.id}`);
        else monthOwner.set(month, outfit.id);
      }
      const render = outfit.render;
      problems.push(...renderProblems(render, outfit.id));
      for (const name of renderNodes(render)) {
        if (!model.nodes.has(name)) problems.push(`${outfit.id}: no node named ${name}`);
      }
      if (render.palette) {
        const { material: name, uOffset, uScale } = render.palette;
        const material = model.document.getRoot().listMaterials().find((m) => m.getName() === name);
        const transform = material?.getBaseColorTextureInfo()?.getExtension<TextureTransform>('KHR_texture_transform');
        if (!material?.getBaseColorTexture() || !transform) problems.push(`${outfit.id}: ${name} has no transformable base-colour texture`);
        if (!(uScale > 0 && uOffset >= 0 && uOffset + uScale <= 1)) problems.push(`${outfit.id}: palette tile ${uOffset}+${uScale} leaves the atlas`);
      }
    }
    if (pack.defaultOutfit === 'seasonal') {
      const uncovered = Array.from({ length: 12 }, (_, i) => i + 1).filter((month) => !monthOwner.has(month));
      if (uncovered.length) problems.push(`"seasonal" has no outfit for months ${uncovered.join(', ')}`);
    } else if (pack.defaultOutfit !== 'none' && !ids.has(pack.defaultOutfit)) {
      problems.push(`default outfit ${pack.defaultOutfit} is not one of its outfits`);
    }
    expect(problems).toEqual([]);
  });

  it('fits the save and the strings without changes to either', () => {
    // A save keeps progress only under ids it can parse, and the UI labels outfits from en.ts.
    expect(isDogKey(pack.id)).toBe(true);
    expect(pack.outfits.filter((outfit) => !isOutfitChoice(outfit.id)).map((outfit) => outfit.id)).toEqual([]);
    expect(pack.outfits.filter((outfit) => en.outfits.labels[outfit.labelKey] === undefined).map((outfit) => outfit.labelKey)).toEqual([]);
  });

  it('keeps traits in range and wants modest', () => {
    for (const value of Object.values(pack.personality)) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(1);
    }
    expect(Object.keys(pack.wantRates).sort()).toEqual([...WANT_IDS].sort());
    for (const rate of Object.values(pack.wantRates)) {
      // Even the quickest want takes five minutes of active play to reach its cap.
      expect(rate).toBeGreaterThanOrEqual(0);
      expect(rate).toBeLessThanOrEqual(WANT_CAP / 5);
    }
  });

  it('keeps a drink fit within the active-play and bowl bounds', () => {
    if (pack.drink === undefined) return;
    const { wantPerMinute, visitSeconds, bowlPerSecond } = pack.drink;
    expect(wantPerMinute).toBeGreaterThanOrEqual(0);
    expect(wantPerMinute).toBeLessThanOrEqual(WANT_CAP / 5);
    expect(visitSeconds).toHaveLength(2);
    const [shortest, longest] = visitSeconds;
    expect(shortest).toBeGreaterThanOrEqual(1);
    expect(longest).toBeGreaterThanOrEqual(shortest);
    expect(longest).toBeLessThanOrEqual(8);
    // Even the shortest sip has time for one whole loop, including the eating fallback.
    const action = pack.actions[resolveAction(pack, 'drink')];
    if (action?.kind === 'loop') expect(shortest).toBeGreaterThanOrEqual(action.clip.seconds);
    expect(bowlPerSecond).toBeGreaterThan(0);
    expect(bowlPerSecond * longest).toBeLessThanOrEqual(1 / 3);
  });

  it('keeps any seated tail gain between 0 and 1', () => {
    if (pack.seatedTailGain === undefined) return;
    expect(Number.isFinite(pack.seatedTailGain)).toBe(true);
    expect(pack.seatedTailGain).toBeGreaterThanOrEqual(0);
    expect(pack.seatedTailGain).toBeLessThanOrEqual(1);
  });

  it('meets its bowls inside the bowl circle but clear of the rim, when it has a meal fit', () => {
    if (pack.meal === undefined) return;
    const { reachM, clipAimsHead } = pack.meal;
    expect(Number.isFinite(reachM)).toBe(true);
    for (const bowl of ['food-bowl', 'water-bowl'] as const) {
      const spot = HOME.spots[bowl];
      const prop = HOME.obstacles.find((o) => Math.hypot(o.x - spot.x, o.z - spot.z) < 0.05)!;
      // The dog's origin stays well clear of the bowl's picking radius. Paw clearance itself is measured
      // from the model, in the evidence the pack's own `meal` comment cites, not here ...
      expect(reachM, bowl).toBeGreaterThan(PROP_SHAPES[bowl].radius + 0.05);
      // ... and the pose lies inside the bowl's navigation circle (the same inside test propExit uses),
      // so it is reached by the straight glide in from the ordinary stand-off.
      expect(reachM, bowl).toBeLessThan(prop.r + pack.radius - 1e-3);
    }
    // Easing the gaze out is only honest for a clip of its own that lowers the head to the bowl.
    if (clipAimsHead) expect(pack.actions.eat, 'eat bound directly, not through a fallback').toBeDefined();
  });

  it('times every contact inside its clip and keeps its grip reach sensible', () => {
    const problems: string[] = [];
    for (const [action, binding] of bindingsOf(pack)) {
      if (binding.kind !== 'once' || binding.contactSeconds === undefined) continue;
      const cue = binding.contactSeconds;
      if (!Number.isFinite(cue) || cue <= 0 || cue > binding.clip.seconds + DURATION_TOLERANCE_S) {
        problems.push(`${action}: contact at ${cue} s, outside its ${binding.clip.seconds} s clip`);
      }
    }
    if (pack.gripReachM !== undefined) {
      const reach = pack.gripReachM;
      // More than half its body ahead, and within the sim's mouth reach.
      if (!Number.isFinite(reach) || reach <= pack.radius * 0.5 || reach > Math.min(pack.radius * 2, MOUTH_REACH)) {
        problems.push(`grip reach ${reach} m is outside ${pack.radius * 0.5} to ${Math.min(pack.radius * 2, MOUTH_REACH)} m`);
      }
    }
    // Where the model's recipe records its low hold, each toy contact falls inside it.
    const grip = RECIPES[`../../assets-source/dogs/${pack.id}/recipe.json`]?.grip;
    if (grip) {
      for (const action of ['pickup', 'drop'] as const) {
        const binding = pack.actions[action];
        if (binding?.kind !== 'once' || binding.contactSeconds === undefined) continue;
        const frame = binding.contactSeconds * grip.fps;
        if (frame < grip.hold[0] - 1e-6 || frame > grip.hold[1] + 1e-6) {
          problems.push(`${action}: contact at frame ${frame.toFixed(2)}, outside the low hold ${grip.hold[0]} to ${grip.hold[1]}`);
        }
      }
    }
    expect(problems).toEqual([]);
  });

  it('fits the phone budget, or a recorded allowance that only ever shrinks', () => {
    const triangles = visibleTriangles(pack, model);
    const bytes = model.bytes.byteLength;
    expect(triangles).toBeGreaterThan(0);
    const overBudget = bytes > PHONE_BUDGET.bytes || triangles > PHONE_BUDGET.triangles;
    const allowance = pack.model.budgetAllowance;
    if (allowance) {
      expect(allowance.reason.trim(), 'an allowance says why, and which gate slims the model').not.toBe('');
      expect(overBudget, 'the model fits the budget now: remove its allowance').toBe(true);
      expect(allowance.bytes, 'lower the byte allowance to what the model needs').toBeLessThanOrEqual(Math.ceil(Math.max(bytes, PHONE_BUDGET.bytes) * ALLOWANCE_SLACK));
      expect(allowance.triangles, 'lower the triangle allowance to what the model needs').toBeLessThanOrEqual(Math.ceil(Math.max(triangles, PHONE_BUDGET.triangles) * ALLOWANCE_SLACK));
    }
    const limit = allowance ?? PHONE_BUDGET;
    const within = bytes <= limit.bytes && triangles <= limit.triangles;
    const summary = `${pack.id}: ${(bytes / 1048576).toFixed(2)} MB and up to ${triangles} triangles on screen, `
      + `against ${(limit.bytes / 1048576).toFixed(2)} MB and ${limit.triangles} triangles`;
    if (DOG_PACKS.includes(pack)) expect(within, summary).toBe(true);
    else if (!within) console.warn(`${summary} (a dev-only pack, so this only warns).`);
  });
});
