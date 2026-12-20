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
  /** Exact decoded size from the pack or furniture record. A source capture has no size record. */
  readonly expectedBytes?: number;
  /** Bytes received so far and the total they are measured against. */
  readonly onBytes?: (loaded: number, total: number) => void;
}

function abortError(signal: AbortSignal): GameViewError {
  const reason: unknown = signal.reason;
  return reason instanceof GameViewError ? reason : new GameViewError('aborted', 'Model loading was cancelled.');
}

export async function fetchModelBytes(url: string, options: FetchModelOptions): Promise<Uint8Array> {
  const bytes = await download(url, options, false);
  const declared = modelLength(bytes);
  if (options.expectedBytes !== undefined && declared !== options.expectedBytes) {
    throw new GameViewError('load-failed', 'A model file does not match its size record.');
  }
  if (declared === bytes.byteLength) return bytes;

  // A fast return can end a successful stream early. Only retry a recognizable prefix
  // of the requested model, once, with the same version URL, signal and deadline.
  if (declared === options.expectedBytes && bytes.byteLength < declared) {
    const whole = await download(url, options, true);
    if (whole.byteLength === declared && modelLength(whole) === declared) {
      options.onBytes?.(declared, declared);
      if (options.signal.aborted) throw abortError(options.signal);
      return whole;
    }
  }
  throw new GameViewError('load-failed', 'A model file is not complete yet.');
}

/** The GLB header describes the decoded bytes, even when HTTP compression changes Content-Length. */
function modelLength(bytes: Uint8Array): number {
  if (bytes.byteLength >= 12) {
    const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    // glTF magic and version 2, little-endian.
    if (header.getUint32(0, true) === 0x46546c67 && header.getUint32(4, true) === 2) return header.getUint32(8, true);
  }
  throw new GameViewError('load-failed', 'A model file is not ready yet.');
}

async function download(url: string, options: FetchModelOptions, fresh: boolean): Promise<Uint8Array> {
  const { signal } = options;
  if (signal.aborted) throw abortError(signal);
  let response: Response;
  try {
    response = await fetch(url, fresh ? { signal, cache: 'reload' } : { signal });
  } catch (error) {
    if (signal.aborted) throw abortError(signal);
    throw new GameViewError('load-failed', 'A model request did not complete.', { cause: error });
  }
  if (response.status !== 200) throw new GameViewError('load-failed', `A model file is not ready yet. The server answered ${response.status}.`);
  const header = Number(response.headers.get('content-length'));
  const total = options.expectedBytes ?? (Number.isFinite(header) && header > 0 ? header : 1);
  if (fresh || !response.body) {
    try {
      const whole = new Uint8Array(await response.arrayBuffer());
      if (signal.aborted) throw abortError(signal);
      if (!fresh) options.onBytes?.(whole.byteLength, whole.byteLength);
      if (signal.aborted) throw abortError(signal);
      return whole;
    } catch (error) {
      if (signal.aborted) throw abortError(signal);
      throw new GameViewError('load-failed', 'A model download was interrupted.', { cause: error });
    }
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
    throw new GameViewError('load-failed', 'A model download was interrupted.', { cause: error });
  }
  const bytes = new Uint8Array(loaded);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  if (signal.aborted) throw abortError(signal);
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
