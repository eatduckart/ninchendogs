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
import { GameViewError } from './errors';

/**
 * The start of the decoder file's SHA-256. The service worker and the host cache the decoder
 * for good, so its URL must change whenever the file does; loaders.test.ts checks this.
 */
export const MESHOPT_DECODER_VERSION = 'fabafaaa29cb';
export const MESHOPT_INTEGRITY = 'sha256-+rr6qinLsc+jZ/IOiW1/bpW4bldeLqht22+MyhqHFS0=';

/**
 * Self-hosted meshopt decoder (a classic script that defines the global MeshoptDecoder).
 * Never a CDN: the game must load offline from its own service worker cache.
 */
export const MESHOPT_DECODER_URL = `${import.meta.env.BASE_URL}decoders/meshopt_decoder.js?v=${MESHOPT_DECODER_VERSION}`;

const selfHosted = { decoder: { url: MESHOPT_DECODER_URL } };
MeshoptCompression.Configuration = selfHosted;

/** Babylon has no abort signal for these operations. Stop waiting with the rest of the
 * home and keep observing the result even if it arrives after the view is gone. */
export function whileLoading<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);
    if (signal.aborted) abort();
    else signal.addEventListener('abort', abort, { once: true });
    void work.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
  });
}

/**
 * Babylon shares one initialization promise across all glTF loads. Its public dispose()
 * clears the promise but leaves the instance installed. Keep the two version-specific
 * fields here, and only retire the instance that this attempt actually used.
 */
export async function prepareModelDecoder(signal: AbortSignal): Promise<void> {
  let script: string | undefined;
  try {
    signal.throwIfAborted();
    if (!MeshoptCompression['_Default']) {
      // A script tag alone cannot cancel a stalled transfer. Browsers can join a retry
      // to that same request. Fetch with the view's signal and run only the checked bytes.
      const response = await fetch(MESHOPT_DECODER_URL, { signal, integrity: MESHOPT_INTEGRITY });
      if (!response.ok) throw new Error('The decoder download is not ready.');
      const blob = await response.blob();
      signal.throwIfAborted();
      script = URL.createObjectURL(blob);
      MeshoptCompression.Configuration = { decoder: { url: script } };
    }
    const instance = MeshoptCompression.Default;
    try {
      await whileLoading(instance['_decoderModulePromise']!, signal);
    } catch (error) {
      if (MeshoptCompression['_Default'] === instance) {
        MeshoptCompression['_Default'] = null;
        instance.dispose();
      }
      throw error;
    }
  } catch (error) {
    if (signal.aborted) throw signal.reason;
    throw new GameViewError('load-failed', 'The model decoder is not ready yet.', { cause: error });
  } finally {
    if (script) {
      MeshoptCompression.Configuration = selfHosted;
      URL.revokeObjectURL(script);
    }
  }
}
