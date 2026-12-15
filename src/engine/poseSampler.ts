/**
 * Writes a blended clip pose onto a dog's nodes and morph targets, every frame, for every
 * property any clip animates (and for the bones the procedural layers touch). Babylon's own
 * animation clock is never started: sampling directly makes seeks exact, blends exact, and
 * means last frame's procedural offsets (mood, gaze, lean) can never accumulate.
 *
 * A property a clip does not key contributes its bind value, as Babylon blending would.
 * Morph targets are driven by name across all the dog's meshes, so a sweater or the second
 * eyelid follows the coat's shape keys without a separate sync.
 */
import type { Animation } from '@babylonjs/core/Animations/animation';
import type { AnimationGroup } from '@babylonjs/core/Animations/animationGroup';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { MorphTarget } from '@babylonjs/core/Morph/morphTarget';
import { clipTime } from './clipTiming';

export interface PoseLayer {
  readonly clip: string;
  readonly time: number;
  readonly loop: boolean;
  readonly weight: number;
}

type NodeProperty = 'position' | 'rotationQuaternion' | 'scaling';
const NODE_PROPERTIES: ReadonlySet<string> = new Set<NodeProperty>(['position', 'rotationQuaternion', 'scaling']);

type Slot =
  | { readonly kind: 'quaternion'; readonly node: TransformNode; readonly bind: Quaternion }
  | { readonly kind: 'vector'; readonly node: TransformNode; readonly property: 'position' | 'scaling'; readonly bind: Vector3 }
  | { readonly kind: 'morph'; readonly name: string; readonly targets: readonly MorphTarget[]; readonly bind: number };

interface ClipTracks {
  readonly from: number;
  readonly fps: number;
  readonly duration: number;
  /** One entry per slot: the animation that keys it in this clip, if any. */
  readonly tracks: readonly (Animation | null)[];
}

export interface PoseSamplerOptions {
  /** Every morph target on the dog's meshes. */
  readonly morphTargets: readonly MorphTarget[];
  /** Morph names a procedural layer owns outright (breath, blink): clips never write them. */
  readonly procedural: ReadonlySet<string>;
  /** Bones a procedural layer offsets: always rewritten, even when no clip keys them. */
  readonly ownedNodes: readonly TransformNode[];
  /** Morph names a procedural layer reads back and adjusts (graded lids): always rewritten. */
  readonly ownedMorphs: readonly string[];
  /** Bones a procedural layer scales (a breathing chest): their scaling is always rewritten. */
  readonly ownedScales?: readonly TransformNode[];
}

export interface PoseSampler {
  has(clip: string): boolean;
  /** Length of a clip in seconds, from the model itself. */
  duration(clip: string): number;
  apply(layers: readonly PoseLayer[]): void;
}

function ensureQuaternion(node: TransformNode): Quaternion {
  node.rotationQuaternion ??= Quaternion.FromEulerVector(node.rotation);
  return node.rotationQuaternion;
}

export function createPoseSampler(groups: readonly AnimationGroup[], options: PoseSamplerOptions): PoseSampler {
  const slots: Slot[] = [];
  const nodeSlot = new Map<TransformNode, Map<NodeProperty, number>>();
  const morphSlot = new Map<string, number>();
  const byName = new Map<string, MorphTarget[]>();
  for (const target of options.morphTargets) byName.set(target.name, [...(byName.get(target.name) ?? []), target]);

  const slotForNode = (node: TransformNode, property: NodeProperty): number => {
    const known = nodeSlot.get(node) ?? new Map<NodeProperty, number>();
    nodeSlot.set(node, known);
    const index = known.get(property);
    if (index !== undefined) return index;
    known.set(property, slots.length);
    slots.push(property === 'rotationQuaternion'
      ? { kind: 'quaternion', node, bind: ensureQuaternion(node).clone() }
      : { kind: 'vector', node, property, bind: node[property].clone() });
    return slots.length - 1;
  };
  const slotForMorph = (name: string): number | null => {
    if (options.procedural.has(name)) return null;
    const index = morphSlot.get(name);
    if (index !== undefined) return index;
    const targets = byName.get(name) ?? [];
    if (!targets.length) return null;
    morphSlot.set(name, slots.length);
    slots.push({ kind: 'morph', name, targets, bind: targets[0].influence });
    return slots.length - 1;
  };

  const keyed = groups.map((group) => {
    const tracks = new Map<number, Animation>();
    for (const { target, animation } of group.targetedAnimations) {
      let index: number | null = null;
      if (target instanceof TransformNode && NODE_PROPERTIES.has(animation.targetProperty)) {
        index = slotForNode(target, animation.targetProperty as NodeProperty);
      } else if (target instanceof MorphTarget && animation.targetProperty === 'influence') {
        index = slotForMorph(target.name);
      }
      if (index !== null && !tracks.has(index)) tracks.set(index, animation);
    }
    return { group, tracks };
  });
  for (const node of options.ownedNodes) slotForNode(node, 'rotationQuaternion');
  for (const name of options.ownedMorphs) slotForMorph(name);
  for (const node of options.ownedScales ?? []) slotForNode(node, 'scaling');

  const clips = new Map<string, ClipTracks>();
  for (const { group, tracks } of keyed) {
    const fps = group.targetedAnimations[0]?.animation.framePerSecond ?? 60;
    clips.set(group.name, {
      from: group.from,
      fps,
      duration: Math.max(0, (group.to - group.from) / fps),
      tracks: slots.map((_, index) => tracks.get(index) ?? null),
    });
  }

  const sumQ = new Quaternion();
  const sumV = new Vector3();
  const sampled = (clip: ClipTracks, frame: number, index: number): unknown => clip.tracks[index]?.evaluate(frame);

  return {
    has: (clip) => clips.has(clip),
    duration: (clip) => clips.get(clip)?.duration ?? 0,
    apply(layers) {
      const live = layers
        .map((layer) => ({ layer, clip: clips.get(layer.clip) }))
        .filter((entry): entry is { layer: PoseLayer; clip: ClipTracks } => !!entry.clip && entry.layer.weight > 0);
      const total = live.reduce((sum, entry) => sum + entry.layer.weight, 0);
      if (!live.length || !(total > 0)) return;
      const frames = live.map(({ layer, clip }) => clip.from + clipTime(layer.time, clip.duration, layer.loop) * clip.fps);
      const weights = live.map(({ layer }) => layer.weight / total);

      for (let index = 0; index < slots.length; index++) {
        const slot = slots[index];
        if (slot.kind === 'quaternion') {
          sumQ.set(0, 0, 0, 0);
          for (let i = 0; i < live.length; i++) {
            const q = (sampled(live[i].clip, frames[i], index) as Quaternion | undefined) ?? slot.bind;
            // Quaternions q and -q are the same turn; keep every contribution on one side.
            const sign = Quaternion.Dot(sumQ, q) < 0 ? -weights[i] : weights[i];
            sumQ.x += q.x * sign; sumQ.y += q.y * sign; sumQ.z += q.z * sign; sumQ.w += q.w * sign;
          }
          ensureQuaternion(slot.node).copyFrom(sumQ.normalize());
        } else if (slot.kind === 'vector') {
          sumV.set(0, 0, 0);
          for (let i = 0; i < live.length; i++) {
            const v = (sampled(live[i].clip, frames[i], index) as Vector3 | undefined) ?? slot.bind;
            sumV.x += v.x * weights[i]; sumV.y += v.y * weights[i]; sumV.z += v.z * weights[i];
          }
          slot.node[slot.property].copyFrom(sumV);
        } else {
          let value = 0;
          for (let i = 0; i < live.length; i++) {
            const sample = sampled(live[i].clip, frames[i], index);
            value += (typeof sample === 'number' ? sample : slot.bind) * weights[i];
          }
          for (const target of slot.targets) target.influence = value;
        }
      }
    },
  };
}
