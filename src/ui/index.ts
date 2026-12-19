/**
 * The Preact UI over the 3D stage. The shell calls mountUi once; from then on the UI renders
 * the HudModel signal, writes the settings signal and calls GameActions. It never touches the
 * sim or the engine, and it names no dog: everything it shows of a dog comes from the HudModel.
 */
import '../design/fonts';
import '../design/app.css';
import { h, render } from 'preact';
import * as pwa from '../pwa';
import { App } from './App';
import type { UiDeps } from './deps';
import { browserEnv } from './env';

export type { StorageUi, UiDeps } from './deps';

export function mountUi(root: HTMLElement, deps: UiDeps): void {
  render(h(App, { ...deps, host: root, pwa, env: browserEnv() }), root);
}
