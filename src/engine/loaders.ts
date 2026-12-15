/**
 * glTF loading support, imported explicitly so the bundle carries only what the dog packs use:
 * the glTF 2.0 loader (which registers the .glb plugin) and the extensions the phone-size
 * derivatives are built with. Each extension module registers itself on import.
 */
import '@babylonjs/loaders/glTF/2.0/glTFLoader';
import '@babylonjs/loaders/glTF/2.0/Extensions/EXT_meshopt_compression';
import '@babylonjs/loaders/glTF/2.0/Extensions/EXT_texture_webp';
import '@babylonjs/loaders/glTF/2.0/Extensions/KHR_materials_specular';
import '@babylonjs/loaders/glTF/2.0/Extensions/KHR_mesh_quantization';
import '@babylonjs/loaders/glTF/2.0/Extensions/KHR_texture_transform';
import { MeshoptCompression } from '@babylonjs/core/Meshes/Compression/meshoptCompression';

/**
 * The start of the decoder file's SHA-256. The service worker and the host cache the decoder
 * for good, so its URL must change whenever the file does; loaders.test.ts checks this.
 */
export const MESHOPT_DECODER_VERSION = 'fabafaaa29cb';

/**
 * Self-hosted meshopt decoder (a classic script that defines the global MeshoptDecoder).
 * Never a CDN: the game must load offline from its own service worker cache.
 */
export const MESHOPT_DECODER_URL = `${import.meta.env.BASE_URL}decoders/meshopt_decoder.js?v=${MESHOPT_DECODER_VERSION}`;

MeshoptCompression.Configuration = { decoder: { url: MESHOPT_DECODER_URL } };
