/**
 * Fetches a dog model and turns it into a Babylon asset container that is not yet in the scene.
 * Fetching ourselves (rather than letting the loader do it) gives a real abort, byte progress,
 * and the browser's normal HTTP and service-worker caching.
 */
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import type { Scene } from '@babylonjs/core/scene';
import { GLTFLoaderAnimationStartMode } from '@babylonjs/loaders/glTF/glTFFileLoader';
import { GameViewError } from './errors';
import { whileLoading } from './loaders';

export interface FetchModelOptions {
  readonly signal: AbortSignal;
  /** Used for progress when the server sends no Content-Length (the pack records the size). */
  readonly expectedBytes: number;
  /** Bytes received so far and the total they are measured against. */
  readonly onBytes?: (loaded: number, total: number) => void;
}

function abortError(signal: AbortSignal): GameViewError {
  const reason: unknown = signal.reason;
  return reason instanceof GameViewError ? reason : new GameViewError('aborted', 'Model loading was cancelled.');
}

export async function fetchModelBytes(url: string, options: FetchModelOptions): Promise<Uint8Array> {
  const { signal } = options;
  if (signal.aborted) throw abortError(signal);
  let response: Response;
  try {
    response = await fetch(url, { signal });
  } catch (error) {
    if (signal.aborted) throw abortError(signal);
    throw new GameViewError('load-failed', `${url} is not ready yet: the request did not complete.`, { cause: error });
  }
  if (!response.ok) throw new GameViewError('load-failed', `${url} is not ready yet: the server answered ${response.status}.`);
  const header = Number(response.headers.get('content-length'));
  const total = Number.isFinite(header) && header > 0 ? header : Math.max(1, options.expectedBytes);
  if (!response.body) {
    const whole = new Uint8Array(await response.arrayBuffer());
    options.onBytes?.(whole.byteLength, whole.byteLength);
    return checkedGlb(whole, url);
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      loaded += value.byteLength;
      options.onBytes?.(loaded, Math.max(total, loaded));
    }
  } catch (error) {
    if (signal.aborted) throw abortError(signal);
    throw new GameViewError('load-failed', `${url} is not ready yet: the download was interrupted.`, { cause: error });
  }
  const bytes = new Uint8Array(loaded);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return checkedGlb(bytes, url);
}

/** A single-page-app fallback can answer a missing model with HTML and a 200; say so plainly. */
function checkedGlb(bytes: Uint8Array, url: string): Uint8Array {
  const isGlb = bytes.byteLength >= 12 && bytes[0] === 0x67 && bytes[1] === 0x6c && bytes[2] === 0x54 && bytes[3] === 0x46;
  if (!isGlb) throw new GameViewError('load-failed', `${url} is not ready yet: the answer was not a model file.`);
  return bytes;
}

/**
 * Parses GLB bytes into a container. Nothing starts playing (the engine drives every clip
 * itself) and nothing is added to the scene until the caller has validated and prepared it.
 * A parse that finishes after cancellation is disposed, so a late model never appears.
 */
export async function loadModelContainer(scene: Scene, bytes: ArrayBufferView, signal: AbortSignal): Promise<AssetContainer> {
  if (signal.aborted) throw abortError(signal);
  let container: AssetContainer;
  let pending: Promise<AssetContainer> | undefined;
  try {
    pending = LoadAssetContainerAsync(bytes, scene, {
      pluginExtension: '.glb',
      pluginOptions: { gltf: { animationStartMode: GLTFLoaderAnimationStartMode.NONE } },
    });
    container = await whileLoading(pending, signal);
  } catch (error) {
    if (signal.aborted) {
      // A late result belongs to this attempt alone. The old scene may already be disposed.
      void pending?.then((late) => late.dispose()).catch(() => undefined);
      throw abortError(signal);
    }
    throw new GameViewError('invalid-asset', 'A model file is not ready: its contents did not parse.', { cause: error });
  }
  if (signal.aborted || scene.isDisposed) {
    container.dispose();
    throw abortError(signal);
  }
  return container;
}
