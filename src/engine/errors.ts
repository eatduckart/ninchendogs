/**
 * The one error type createGameView rejects with. The shell only needs to know that the view
 * is not ready (it then shows its calm "getting things ready" retry); `kind` and `dog` are for
 * the dev log. Whatever the kind, everything that was created has already been disposed.
 */
import type { DogId } from '../dogs/types';

export type GameViewErrorKind =
  /** The device or browser cannot give us a WebGL2 context. */
  | 'webgl-unavailable'
  /** Getting ready took longer than the allowed time. */
  | 'timeout'
  /** The caller cancelled (for example the shell moved on). */
  | 'aborted'
  /** The GPU context went away while getting ready; a retry needs a fresh canvas. */
  | 'context-lost'
  /** A model could not be fetched. */
  | 'load-failed'
  /** A model arrived but does not match its pack (missing clip, bone or required action). */
  | 'invalid-asset';

export class GameViewError extends Error {
  readonly kind: GameViewErrorKind;
  /** The dog whose model was being prepared, when the error concerns one. */
  readonly dog: DogId | null;

  constructor(kind: GameViewErrorKind, message: string, options: { dog?: DogId; cause?: unknown } = {}) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = 'GameViewError';
    this.kind = kind;
    this.dog = options.dog ?? null;
  }
}

export const isGameViewError = (value: unknown): value is GameViewError => value instanceof GameViewError;

/**
 * Wraps anything thrown while getting ready. A typed error keeps its kind; it gains the dog it
 * concerns when one is given and it did not say already.
 */
export function asGameViewError(error: unknown, fallback: GameViewErrorKind, dog?: DogId): GameViewError {
  if (isGameViewError(error)) {
    return dog === undefined || error.dog !== null ? error : new GameViewError(error.kind, error.message, { dog, cause: error.cause });
  }
  const message = error instanceof Error ? error.message : String(error);
  return new GameViewError(fallback, message, { dog, cause: error });
}
