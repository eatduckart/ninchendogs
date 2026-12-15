/** Small scene-graph helpers shared by the dog layers and the home scene. */
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Matrix } from '@babylonjs/core/Maths/math.vector';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Node } from '@babylonjs/core/node';

/**
 * A node's world matrix from freshly computed ancestors. getWorldMatrix() can return a matrix
 * cached earlier in the frame, before the pose sampler or a procedural layer moved a parent.
 */
export function freshWorldMatrix(node: TransformNode): Matrix {
  const chain: TransformNode[] = [];
  for (let n: Node | null = node; n; n = n.parent) if (n instanceof TransformNode) chain.unshift(n);
  for (const n of chain) n.computeWorldMatrix(true);
  return node.getWorldMatrix();
}

export function freshPosition(node: TransformNode): Vector3 {
  return freshWorldMatrix(node).getTranslation();
}

const followRotation = new Quaternion();
const followPosition = new Vector3();

/**
 * Places an unparented node at another node's world position and rotation, at scale 1, so a
 * carried toy follows a jaw without inheriting any squash from the rig.
 */
export function followNode(carried: TransformNode, socket: TransformNode): void {
  freshWorldMatrix(socket).decompose(undefined, followRotation, followPosition);
  carried.position.copyFrom(followPosition);
  (carried.rotationQuaternion ??= Quaternion.Identity()).copyFrom(followRotation);
  carried.scaling.setAll(1);
}
