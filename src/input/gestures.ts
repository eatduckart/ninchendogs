/**
 * Pointer input on the game canvas, turned into sim intents by gestureMachine.ts. One pointer at
 * a time; touch, pen and mouse behave the same. A stroke survives URL-bar resizes and ends gently
 * on rotation, fold, a hidden page or a cancelled pointer.
 */
import type { GameView } from '../engine/types';
import type { Intent } from '../sim/types';
import {
  GESTURE,
  IDLE,
  pointerCancel,
  pointerDown,
  pointerHeld,
  pointerMove,
  pointerUp,
  type GestureState,
  type GestureStep,
  type PointerSample,
} from './gestureMachine';
import { isFoldOrRotate, readViewport } from './viewport';

/** `onEmptyTap` hears a tap on nothing the dogs care about (the wall, the window), which sends no intent. */
export function attachGestures(
  canvas: HTMLCanvasElement,
  view: Pick<GameView, 'pick'>,
  onIntent: (intent: Intent) => void,
  onEmptyTap: () => void = () => {},
): () => void {
  canvas.style.touchAction = 'none';
  canvas.style.setProperty('user-select', 'none');
  canvas.style.setProperty('-webkit-user-select', 'none');
  canvas.style.setProperty('-webkit-touch-callout', 'none');

  let state: GestureState = IDLE;
  let hold: ReturnType<typeof setTimeout> | null = null;
  let viewport = readViewport(window);

  const clearHold = (): void => {
    if (hold !== null) clearTimeout(hold);
    hold = null;
  };
  const apply = (step: GestureStep): void => {
    state = step.state;
    if (state.kind !== 'pressed') clearHold();
    for (const intent of step.intents) onIntent(intent);
    if (step.emptyTap) onEmptyTap();
  };
  const sample = (event: PointerEvent): PointerSample => ({ x: event.clientX, y: event.clientY, t: event.timeStamp });

  const onDown = (event: PointerEvent): void => {
    if (!event.isPrimary || state.kind !== 'idle') return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const target = view.pick(event.clientX, event.clientY);
    apply(pointerDown(state, event.pointerId, sample(event), target));
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      // Capture is a nicety (the stroke keeps going past the canvas edge); input works without it.
    }
    if (target.kind === 'dog') hold = setTimeout(() => apply(pointerHeld(state, performance.now())), GESTURE.holdMs);
  };
  const onMove = (event: PointerEvent): void => {
    if (state.kind === 'idle' || state.pointer !== event.pointerId) return;
    const target = state.kind === 'petting' ? view.pick(event.clientX, event.clientY) : { kind: 'none' as const };
    apply(pointerMove(state, event.pointerId, sample(event), target));
  };
  const onUp = (event: PointerEvent): void => {
    if (state.kind === 'idle' || state.pointer !== event.pointerId) return;
    apply(pointerUp(state, event.pointerId, sample(event)));
  };
  const onCancel = (event: PointerEvent): void => apply(pointerCancel(state, event.pointerId));
  const endAll = (): void => apply(pointerCancel(state));
  const onHidden = (): void => {
    if (document.visibilityState === 'hidden') endAll();
  };
  const onResize = (): void => {
    const next = readViewport(window);
    if (isFoldOrRotate(viewport, next)) endAll();
    viewport = next;
  };
  const noMenu = (event: Event): void => event.preventDefault();

  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onCancel);
  canvas.addEventListener('contextmenu', noMenu);
  document.addEventListener('visibilitychange', onHidden);
  window.addEventListener('blur', endAll);
  window.addEventListener('resize', onResize);
  window.visualViewport?.addEventListener('resize', onResize);
  window.screen?.orientation?.addEventListener('change', onResize);

  return () => {
    endAll();
    canvas.removeEventListener('pointerdown', onDown);
    canvas.removeEventListener('pointermove', onMove);
    canvas.removeEventListener('pointerup', onUp);
    canvas.removeEventListener('pointercancel', onCancel);
    canvas.removeEventListener('contextmenu', noMenu);
    document.removeEventListener('visibilitychange', onHidden);
    window.removeEventListener('blur', endAll);
    window.removeEventListener('resize', onResize);
    window.visualViewport?.removeEventListener('resize', onResize);
    window.screen?.orientation?.removeEventListener('change', onResize);
  };
}
