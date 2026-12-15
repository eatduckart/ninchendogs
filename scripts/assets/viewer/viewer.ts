/**
 * Developer model viewer. Loads every dog pack's model with Babylon through exactly the loader
 * modules imported below (the same set the engine needs), reports what loaded, and renders
 * stills on request; run.mjs drives it with Playwright. Nothing here names a dog: it reads the
 * registry, developer-only packs included.
 */
// The glTF 2.0 loader registers the .glb plugin. Every extension the shipped models use must be
// imported too: a missing required one fails the load, a missing optional one is ignored.
import '@babylonjs/loaders/glTF/2.0/glTFLoader';
import '@babylonjs/loaders/glTF/2.0/Extensions/EXT_meshopt_compression';
import '@babylonjs/loaders/glTF/2.0/Extensions/EXT_texture_webp';
import '@babylonjs/loaders/glTF/2.0/Extensions/KHR_mesh_quantization';
import '@babylonjs/loaders/glTF/2.0/Extensions/KHR_texture_transform';
import '@babylonjs/core/Animations/animatable';
import type { AnimationGroup } from '@babylonjs/core/Animations/animationGroup';
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import { Engine } from '@babylonjs/core/Engines/engine';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { MeshoptCompression } from '@babylonjs/core/Meshes/Compression/meshoptCompression';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { devPacks } from '../../../src/dogs/registry';
import type { ActionBinding, DogPack, OutfitDef } from '../../../src/dogs/types';

// The self-hosted decoder, copied from the meshoptimizer that encoded the models.
MeshoptCompression.Configuration = { decoder: { url: '/decoders/meshopt_decoder.js' } };

interface MeshReport { name: string; vertices: number; triangles: number; morphTargets: number; skinned: boolean }
interface DogReport {
  id: string;
  url: string;
  ok: boolean;
  error?: string;
  loadMs: number;
  meshes: MeshReport[];
  skeletons: number;
  animationGroups: { name: string; seconds: number }[];
  /** Largest vertex offset each morph target makes, in the model's own units. */
  morphReach: Record<string, number>;
  /** Pack references Babylon could not find in the loaded model. */
  missing: string[];
  variants: string[];
}
export interface ViewerReport { babylon: string; renderer: string; webgl: number; dogs: DogReport[] }
interface ViewerApi { readonly report: Promise<ViewerReport>; show(id: string, variant: string): Promise<void> }
declare global {
  interface Window { viewer?: ViewerApi }
}

interface Loaded { pack: DogPack; container: AssetContainer; holder: TransformNode; textures: Map<string, BaseTexture> }

const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
const engine = new Engine(canvas, true, { preserveDrawingBuffer: true, stencil: true });
const scene = new Scene(engine);
scene.useRightHandedSystem = true; // the game's convention: glTF needs no flip
scene.clearColor = new Color4(0.957, 0.937, 0.902, 1);
const camera = new ArcRotateCamera('camera', -Math.PI / 2 + 0.6, 1.25, 1.4, Vector3.Zero(), scene);
camera.minZ = 0.01;
new HemisphericLight('sky', new Vector3(0, 1, 0), scene).intensity = 0.85;
new DirectionalLight('sun', new Vector3(-0.4, -1, 0.6), scene).intensity = 0.6;

const fps = (group: AnimationGroup) => group.targetedAnimations[0]?.animation.framePerSecond ?? 60;
const clipsOf = (binding: ActionBinding) => (binding.kind === 'posture' ? [binding.enter, binding.hold, binding.exit] : [binding.clip]);
const nodeNamed = (container: AssetContainer, name: string) =>
  container.meshes.find((m) => m.name === name) ?? container.transformNodes.find((n) => n.name === name);

/** Base colour only, as the game's soft-cel shading samples it. */
function useBaseColour(container: AssetContainer): Map<string, BaseTexture> {
  const textures = new Map<string, BaseTexture>();
  const converted = new Map<PBRMaterial, StandardMaterial>();
  for (const mesh of container.meshes) {
    const source = mesh.material;
    if (!(source instanceof PBRMaterial)) continue;
    let material = converted.get(source);
    if (!material) {
      material = new StandardMaterial(`${source.name} base colour`, scene);
      material.diffuseColor = source.albedoColor.toGammaSpace();
      material.diffuseTexture = source.albedoTexture;
      material.specularColor = Color3.Black();
      material.emissiveColor = material.diffuseColor.scale(0.32);
      material.backFaceCulling = source.backFaceCulling;
      if (source.albedoTexture) textures.set(source.name, source.albedoTexture);
      converted.set(source, material);
    }
    mesh.material = material;
  }
  return textures;
}

/** How far each morph target moves its mesh as Babylon loaded it (largest vertex offset). */
function morphReach(container: AssetContainer): Map<string, number> {
  const reach = new Map<string, number>();
  for (const mesh of container.meshes) {
    const manager = mesh.morphTargetManager;
    const base = mesh.getVerticesData('position');
    for (let t = 0; manager && base && t < manager.numTargets; t++) {
      const target = manager.getTarget(t);
      const moved = target.getPositions();
      let largest = 0;
      for (let i = 0; moved && i < base.length; i++) largest = Math.max(largest, Math.abs(moved[i]! - base[i]!));
      reach.set(target.name, Math.max(reach.get(target.name) ?? 0, largest));
    }
  }
  return reach;
}

function missingReferences(
  pack: DogPack,
  container: AssetContainer,
  textures: Map<string, BaseTexture>,
  reach: Map<string, number>,
): string[] {
  const missing: string[] = [];
  const groups = new Map(container.animationGroups.map((g) => [g.name, (g.to - g.from) / fps(g)]));
  for (const [action, binding] of Object.entries(pack.actions)) {
    for (const ref of binding ? clipsOf(binding) : []) {
      const seconds = groups.get(ref.clip);
      if (seconds === undefined || Math.abs(seconds - ref.seconds) > 0.02) missing.push(`${action}: clip ${ref.clip}`);
    }
  }
  const { bones, morphs } = pack;
  for (const name of [bones.root, bones.neck, bones.head, bones.jaw, bones.earL, bones.earR, ...(bones.tail ?? []), bones.carrySocket]) {
    if (name && !nodeNamed(container, name)) missing.push(`bone ${name}`);
  }
  for (const name of [...(morphs.blink ?? []), morphs.breath, ...(morphs.lids ?? [])]) {
    if (name && !reach.has(name)) missing.push(`morph ${name}`);
    else if (name && !(reach.get(name)! > 0)) missing.push(`morph ${name} moves nothing`);
  }
  for (const outfit of pack.outfits) {
    const render = outfit.render;
    for (const name of [...(render.garments ?? []), ...(render.show ?? []), ...(render.hide ?? [])]) {
      if (!nodeNamed(container, name)) missing.push(`${outfit.id}: node ${name}`);
    }
    if (render.palette && !textures.has(render.palette.material)) missing.push(`${outfit.id}: material ${render.palette.material}`);
  }
  return missing;
}

function resolveOutfit(pack: DogPack, choice: string, month: number): OutfitDef | undefined {
  return choice === 'seasonal' ? pack.outfits.find((o) => o.months?.includes(month)) : pack.outfits.find((o) => o.id === choice);
}

function applyOutfit(loaded: Loaded, outfit: OutfitDef | undefined) {
  if (!outfit) return;
  const render = outfit.render;
  for (const name of [...(render.garments ?? []), ...(render.show ?? [])]) nodeNamed(loaded.container, name)?.setEnabled(true);
  for (const name of render.hide ?? []) nodeNamed(loaded.container, name)?.setEnabled(false);
  const texture = render.palette && loaded.textures.get(render.palette.material);
  if (render.palette && texture instanceof Texture) {
    texture.uOffset = render.palette.uOffset;
    texture.uScale = render.palette.uScale;
  }
}

/** Pauses the idle clip at `seconds`, so every picture shows a real authored pose. */
function holdIdle(loaded: Loaded, seconds: number) {
  for (const group of loaded.container.animationGroups) group.stop();
  const idle = loaded.pack.actions.idle;
  const group = idle && loaded.container.animationGroups.find((g) => g.name === clipsOf(idle)[0]!.clip);
  if (!group) return;
  group.start(true, 1, group.from, group.to);
  group.goToFrame(group.from + seconds * fps(group));
  group.pause();
}

/** Frames the whole dog, or the face for a close-up, from its posed (skinned) bounds. */
function frame(loaded: Loaded, closeUp: boolean) {
  scene.render(); // poses the skeleton so skinned bounds are current
  // Babylon also hands plain transform nodes to this predicate, despite its type.
  const visible = (node: AbstractMesh) => node instanceof AbstractMesh && node.isEnabled() && node.getTotalVertices() > 0;
  for (const mesh of loaded.container.meshes) if (visible(mesh)) mesh.refreshBoundingInfo({ applySkeleton: true, applyMorph: true });
  const { min, max } = loaded.holder.getHierarchyBoundingVectors(true, visible);
  const size = max.subtract(min);
  const head = nodeNamed(loaded.container, loaded.pack.bones.head);
  camera.target = closeUp && head ? head.getAbsolutePosition().clone() : min.add(size.scale(0.5));
  camera.radius = closeUp ? loaded.pack.model.heightM * 0.9 : Math.max(size.x, size.y, size.z) * 1.9;
}

const loaded = new Map<string, Loaded>();

async function load(pack: DogPack): Promise<DogReport> {
  const report: DogReport = {
    id: pack.id, url: pack.model.url, ok: false, loadMs: 0, meshes: [], skeletons: 0,
    animationGroups: [], morphReach: {}, missing: [], variants: [],
  };
  const started = performance.now();
  try {
    const container = await LoadAssetContainerAsync(pack.model.url, scene, { pluginExtension: '.glb' });
    report.loadMs = Math.round(performance.now() - started);
    container.addAllToScene();
    // Babylon 8.56 otherwise binds only targets already above zero, and a target that rises
    // from zero later (a blink, a lid, a breath) never reaches the screen. The engine needs this too.
    for (const manager of container.morphTargetManagers) {
      manager.optimizeInfluencers = false;
      manager.numMaxInfluencers = manager.numTargets;
    }
    const holder = new TransformNode(`${pack.id} holder`, scene);
    holder.rotation.y = pack.model.visualYaw;
    for (const node of [...container.meshes, ...container.transformNodes]) if (!node.parent) node.parent = holder;
    const textures = useBaseColour(container);
    loaded.set(pack.id, { pack, container, holder, textures });
    holder.setEnabled(false);

    report.meshes = container.meshes.filter((m) => m.getTotalVertices() > 0).map((m) => ({
      name: m.name,
      vertices: m.getTotalVertices(),
      triangles: m.getTotalIndices() / 3,
      morphTargets: m.morphTargetManager?.numTargets ?? 0,
      skinned: m.skeleton !== null,
    }));
    report.skeletons = container.skeletons.length;
    report.animationGroups = container.animationGroups.map((g) => ({ name: g.name, seconds: Math.round(((g.to - g.from) / fps(g)) * 1000) / 1000 }));
    const reach = morphReach(container);
    report.morphReach = Object.fromEntries([...reach].map(([name, value]) => [name, Math.round(value * 1e4) / 1e4]));
    report.missing = missingReferences(pack, container, textures, reach);
    report.variants = ['default', ...pack.outfits.map((o) => o.id), ...(pack.morphs.blink?.length ? ['blink'] : [])];
    report.ok = report.missing.length === 0;
  } catch (error) {
    report.error = error instanceof Error ? error.message : String(error);
  }
  return report;
}

/**
 * Babylon skips a mesh until its shader has compiled, so a first frame can show a dog without
 * its sweater, or no dog at all. Every picture waits until the whole scene is ready.
 */
async function show(id: string, variant: string) {
  const target = loaded.get(id);
  if (!target) throw new Error(`No loaded dog ${id}`);
  for (const other of loaded.values()) other.holder.setEnabled(other === target);
  const month = new Date().getMonth() + 1;
  applyOutfit(target, resolveOutfit(target.pack, variant === 'default' || variant === 'blink' ? target.pack.defaultOutfit : variant, month));
  holdIdle(target, 1);
  const blink = new Set(target.pack.morphs.blink ?? []);
  if (variant === 'blink') {
    for (const manager of target.container.morphTargetManagers) {
      for (let i = 0; i < manager.numTargets; i++) if (blink.has(manager.getTarget(i).name)) manager.getTarget(i).influence = 1;
    }
  }
  await scene.whenReadyAsync();
  frame(target, variant === 'blink');
  scene.render();
}

async function run(): Promise<ViewerReport> {
  const dogs: DogReport[] = [];
  for (const pack of devPacks()) dogs.push(await load(pack));
  const gl = engine.getGlInfo();
  const report = { babylon: Engine.Version, renderer: gl.renderer, webgl: engine.webGLVersion, dogs };
  document.querySelector('#report')!.textContent = JSON.stringify(report, null, 2);
  return report;
}

window.viewer = { report: run(), show };
