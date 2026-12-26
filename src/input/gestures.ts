/**
 * Pointer input on the game canvas, turned into sim intents by gestureMachine.ts. One pointer at
 * a time; touch, pen and mouse behave the same. A hand resting still on a dog keeps the petting going
 * (a gentle tick while the stroke lasts). A stroke survives URL-bar resizes and ends gently on
 * release (on the canvas or anywhere else), a lost pointer capture, rotation, fold, a hidden page, a
 * lost focus or a cancelled pointer.
 */
import type { GameView } from '../engine/types';
import type { ToyId } from '../game/ids';
import type { Intent, Vec2 } from '../sim/types';
import {
  GESTURE,
  IDLE,
  flickAtLift,
  pointerCancel,
  pointerDown,
  pointerHeld,
  pointerMove,
  pointerStill,
  pointerUp,
  type Flick,
  type GestureState,
  type GestureStep,
  type PointerSample,
} from './gestureMachine';
import { isFoldOrRotate, readViewport } from './viewport';

export interface ToyDrag {
  aiming(toy: ToyId | null): void;
  floorAt(x: number, y: number, flick?: Flick): Vec2 | null;
}

export type PetEnd = 'lift' | 'interrupted';

export function attachGestures(
  canvas: HTMLCanvasElement,
  view: Pick<GameView, 'pick'>,
  onIntent: (intent: Intent, petEnd?: PetEnd) => void,
  drag?: ToyDrag,
): () => void {
  canvas.style.touchAction = 'none';
  canvas.style.setProperty('user-select', 'none');
  canvas.style.setProperty('-webkit-user-select', 'none');
  canvas.style.setProperty('-webkit-touch-callout', 'none');

  let state: GestureState = IDLE;
  let hold: ReturnType<typeof setTimeout> | null = null;
  /** Ticks only while a stroke lasts, so a still hand keeps the petting alive. */
  let still: ReturnType<typeof setInterval> | null = null;
  let viewport = readViewport(window);

  const clearHold = (): void => {
    if (hold !== null) clearTimeout(hold);
    hold = null;
  };
  const clearStill = (): void => {
    if (still !== null) clearInterval(still);
    still = null;
  };
  const apply = (step: GestureStep, petEnd: PetEnd = 'interrupted'): void => {
    const wasAiming = state.kind === 'aiming';
    state = step.state;
    if (state.kind !== 'pressed') clearHold();
    if (state.kind !== 'petting') clearStill();
    // A quarter of the interval keeps the longest quiet gap near 1.25 s, inside the sim's timeout.
    else if (still === null) still = setInterval(() => apply(pointerStill(state, performance.now())), GESTURE.stillPetMs / 4);
    if (state.kind === 'aiming' && !wasAiming) drag?.aiming(state.toy);
    for (const intent of step.intents) {
      if (intent.kind === 'pet' && intent.phase === 'end') onIntent(intent, petEnd);
      else onIntent(intent);
    }
    if (wasAiming && state.kind !== 'aiming') drag?.aiming(null);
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
    const point = sample(event);
    // A press on a dog already has its target. A drag that began beside one can reach it on
    // the first move past tap slop or any later move. Keep picking during a stroke for region changes.
    const needsPick = state.kind === 'pressed'
      ? state.target.kind !== 'dog' && state.target.kind !== 'toy' &&
        Math.hypot(point.x - state.start.x, point.y - state.start.y) > GESTURE.slopPx
      : state.kind !== 'aiming';
    const target = needsPick ? view.pick(point.x, point.y) : { kind: 'none' as const };
    apply(pointerMove(state, event.pointerId, point, target));
  };
  const onUp = (event: PointerEvent): void => {
    if (state.kind === 'idle' || state.pointer !== event.pointerId) return;
    const point = sample(event);
    // A short flick may arrive as just a down and an up.
    if (state.kind === 'pressed' && state.target.kind === 'toy') {
      apply(pointerMove(state, event.pointerId, point, { kind: 'none' }));
    }
    let aim: Vec2 | null = null;
    if (state.kind === 'aiming' && drag) {
      const flick = flickAtLift(state.samples, point);
      aim = flick ? drag.floorAt(point.x, point.y, flick) : drag.floorAt(point.x, point.y);
    }
    apply(pointerUp(state, event.pointerId, point, aim), 'lift');
  };
  const onCancel = (event: PointerEvent): void => apply(pointerCancel(state, event.pointerId));
  /**
   * A release the canvas never hears (capture lost or never taken, and the finger lifted over the
   * HUD) still ends the stroke gently, so the resting-hand ticks never outlast the touch.
   */
  const onReleaseElsewhere = (event: PointerEvent): void => {
    if (event.target === canvas) return;
    // Keep the last canvas sample for the sim. Only a matching up is a lift.
    apply(pointerCancel(state, event.pointerId), event.type === 'pointerup' ? 'lift' : 'interrupted');
  };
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
  canvas.addEventListener('lostpointercapture', onCancel);
  canvas.addEventListener('contextmenu', noMenu);
  window.addEventListener('pointerup', onReleaseElsewhere);
  window.addEventListener('pointercancel', onReleaseElsewhere);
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
    canvas.removeEventListener('lostpointercapture', onCancel);
    canvas.removeEventListener('contextmenu', noMenu);
    window.removeEventListener('pointerup', onReleaseElsewhere);
    window.removeEventListener('pointercancel', onReleaseElsewhere);
    document.removeEventListener('visibilitychange', onHidden);
    window.removeEventListener('blur', endAll);
    window.removeEventListener('resize', onResize);
    window.visualViewport?.removeEventListener('resize', onResize);
    window.screen?.orientation?.removeEventListener('change', onResize);
  };
}
