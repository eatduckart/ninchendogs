// @vitest-environment happy-dom
import { afterEach, expect, test } from 'vitest';
import type { GameFeatures } from '../../config/gates';
import { en } from '../../strings/en';
import { HINT_FIRST_MS, HINT_GAP_MS, HINT_SHOWN_MS } from '../hints/sequence';
import { byTestId, click, dogChip, mountApp, readyHud } from '../test-harness';

let app: ReturnType<typeof mountApp> | undefined;
afterEach(() => {
  app?.unmount();
  app = undefined;
});

function home(controls: GameFeatures['hud.sceneControls']) {
  const features = { 'hud.sceneControls': controls };
  app = mountApp({ hud: readyHud([dogChip('a', 'Nova'), dogChip('b', 'Juniper')], { features }) });
  return app;
}

test.each(['plain', 'outline', 'outline-scrim'] as const)('%s keeps named controls and hands focus back to each icon', (controls) => {
  const { host } = home(controls);
  const settings = byTestId(host, 'open-settings');
  const care = byTestId(host, 'care-open');
  expect(host.querySelector('h1')?.textContent).toBe(en.appName);
  for (const [button, name] of [[settings, en.hud.openSettings], [care, en.care.open]] as const) {
    expect(button.textContent).toBe('');
    expect(button.getAttribute('aria-label')).toBe(name);
    expect(button.title).toBe(name);
    expect(button.querySelector('svg')).not.toBeNull();
    expect(button.querySelector('svg:not([aria-hidden="true"])')).toBeNull();
  }
  expect(settings.getAttribute('aria-haspopup')).toBe('dialog');
  click(settings);
  click(host.querySelector(`[aria-label="${en.settings.close}"]`)!);
  expect(document.activeElement).toBe(settings);
  expect(care.getAttribute('aria-expanded')).toBe('false');
  click(care);
  expect(care.getAttribute('aria-expanded')).toBe('true');
  expect(host.querySelector(`#${care.getAttribute('aria-controls')}`)?.getAttribute('role')).toBe('group');
  expect(document.activeElement).toBe(byTestId(host, 'care-food'));
  for (const choice of ['food', 'water', 'toy', 'call'] as const) {
    expect(byTestId(host, `care-${choice}`).textContent).toBe(en.care[choice]);
  }
  click(byTestId(host, 'care-water'));
  expect(document.activeElement).toBe(care);
  expect(care.getAttribute('aria-expanded')).toBe('false');
});

test('the provisional plates keep both labels', () => {
  const { host } = home('plates');
  expect(byTestId(host, 'open-settings').textContent).toBe(en.hud.openSettings);
  expect(byTestId(host, 'care-open').textContent).toBe(en.care.open);
});

test('the first Care hint pairs its words with the same hand as the button', () => {
  const { host, advance } = home('outline');
  advance(HINT_FIRST_MS);
  expect(host.querySelector('.nd-hint')?.textContent).toBe(en.hints.pet);
  expect(host.querySelector('.nd-hint svg')).toBeNull();
  advance(HINT_SHOWN_MS + HINT_GAP_MS);
  const hint = host.querySelector('.nd-hint');
  expect(hint?.textContent).toBe(en.hints.care);
  const hand = hint?.querySelector('svg[aria-hidden="true"]');
  expect(hand?.innerHTML).toBe(byTestId(host, 'care-open').querySelector('svg')?.innerHTML);
  click(byTestId(host, 'care-open'));
  expect(host.querySelector('.nd-hint')).toBeNull();
});
