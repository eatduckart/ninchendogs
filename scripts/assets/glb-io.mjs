/**
 * glTF I/O shared by the dog asset tools: every extension registered, meshopt codecs ready,
 * so any source GLB (compressed or not) can be read and any output written.
 */
import { createHash } from 'node:crypto';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

export async function createIO() {
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
  return new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
}

export function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}
