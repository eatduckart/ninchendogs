/**
 * Dev mode tools (D8). Load this module only through a dynamic import while
 * settings.devMode is on, so none of it (Preact views, styles) enters the main bundle:
 *
 *   const { openDevTools } = await import('./dev');
 *   openDevTools({ hooks, settings, version: VERSION_LABEL });
 *
 * The tools remove themselves when devMode turns off; calling openDevTools again (with new
 * deps, for example after a retried load) re-renders in place.
 */
import './dev.css';
import { effect } from '@preact/signals';
import { h, render } from 'preact';
import { DevTools } from './DevTools';
import { installDevReadout } from './snapshot';
import { DEV_ROOT_ID } from './state';
import type { DevToolsDeps } from './types';

/**
 * Taps, drags and keys on the dev tools must not reach the game's own listeners (which also
 * keeps a page-level touchmove guard from stopping the panel scrolling). Gesture ends are
 * left alone: a stroke that began on a dog and ends over the panel must still finish.
 */
const CONTAINED_EVENTS = ['pointerdown', 'pointermove', 'touchstart', 'touchmove', 'wheel', 'click', 'keydown', 'keyup'] as const;

let mounted: { readonly root: HTMLElement; stopWatching: () => void; removeReadout: () => void } | null = null;

const contain = (event: Event): void => event.stopPropagation();

export function openDevTools(deps: DevToolsDeps): void {
  if (!deps.settings.peek().devMode) return;
  if (!mounted) {
    const root = document.createElement('div');
    root.id = DEV_ROOT_ID;
    root.className = 'dev-root';
    for (const type of CONTAINED_EVENTS) root.addEventListener(type, contain, { passive: true });
    document.body.append(root);
    mounted = { root, stopWatching: () => {}, removeReadout: () => {} };
  }
  mounted.stopWatching();
  // The motion-audit readout (window.ninchendogsDev.snapshot()), for these hooks.
  mounted.removeReadout();
  mounted.removeReadout = installDevReadout(deps.hooks);
  render(h(DevTools, deps), mounted.root);
  // Runs once now (dev mode is on) and again whenever settings change.
  mounted.stopWatching = effect(() => {
    if (!deps.settings.value.devMode) closeDevTools();
  });
}

export function closeDevTools(): void {
  if (!mounted) return;
  const { root, stopWatching, removeReadout } = mounted;
  mounted = null;
  stopWatching();
  removeReadout();
  render(null, root);
  root.remove();
}
