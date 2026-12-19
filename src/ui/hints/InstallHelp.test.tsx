// @vitest-environment happy-dom
import { act } from 'preact/test-utils';
import { afterEach, expect, test } from 'vitest';
import { en } from '../../strings/en';
import { HINTS_KEY } from '../storage';
import { MemoryStorage } from '../test-fakes';
import { byTestId, click, mountApp, settle } from '../test-harness';
import { firstRunCards, INSTALL_CARD } from './FirstRunHints';
import { HINT_FIRST_MS } from './sequence';

let app: ReturnType<typeof mountApp> | null = null;
function mount(storage: MemoryStorage, ios = true) {
  app = mountApp({ storage, ios });
  return app;
}

afterEach(() => {
  app?.unmount();
  app = null;
});

const seen = () => {
  const storage = new MemoryStorage();
  storage.setItem(HINTS_KEY, JSON.stringify(['pet', 'care']));
  return storage;
};

function escape(el: HTMLElement): KeyboardEvent {
  const key = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
  act(() => { el.dispatchEvent(key); });
  return key;
}

test('Home Screen help announces its title without taking focus, and Escape returns to Settings', async () => {
  const m = mount(seen());
  const care = byTestId(m.host, 'care-open');
  care.focus();
  await settle(() => m.clock.advanceBy(HINT_FIRST_MS));
  const live = m.host.querySelector('.nd-sr-only[role="status"]');
  expect(live?.textContent).toBe(en.installHelp.title);
  expect(document.activeElement).toBe(care);
  const dismiss = m.host.querySelector('.nd-card button') as HTMLButtonElement;
  dismiss.focus();
  expect(escape(dismiss).defaultPrevented).toBe(true);
  expect(m.host.querySelector('.nd-card')).toBeNull();
  expect(document.activeElement).toBe(byTestId(m.host, 'open-settings'));
  expect(JSON.parse(m.storage.getItem(HINTS_KEY) ?? '[]')).toContain(INSTALL_CARD);
});

test('Settings offers the steps again after a reload, and Escape closes only the steps', () => {
  const storage = seen();
  const first = mountApp({ storage, ios: true });
  first.advance(HINT_FIRST_MS);
  first.unmount();
  const m = mount(storage);
  m.advance(HINT_FIRST_MS);
  expect(m.host.querySelector('.nd-card')).toBeNull();
  click(byTestId(m.host, 'open-settings'));
  const help = byTestId(m.host, 'install-help-open');
  const sheet = m.host.querySelector('dialog[open]');
  expect(help.textContent).toContain(en.installHelp.title);
  expect(help.getAttribute('aria-expanded')).toBe('false');
  help.focus();
  click(help);
  expect(help.getAttribute('aria-expanded')).toBe('true');
  expect(sheet?.textContent).toContain(en.installHelp.share);
  expect(sheet?.textContent).toContain(en.installHelp.add);
  expect(escape(help).defaultPrevented).toBe(true);
  expect(document.activeElement).toBe(help);
  expect(sheet?.hasAttribute('open')).toBe(true);
  expect(sheet?.textContent).not.toContain(en.installHelp.add);
  expect(m.pwa.promptInstall).not.toHaveBeenCalled();
});

test('Home Screen help waits for Care, then steps aside for a picker without a second announcement', async () => {
  const storage = seen();
  const m = mount(storage);
  const care = byTestId(m.host, 'care-open');
  const live = m.host.querySelector('.nd-sr-only[role="status"]');
  click(care);
  m.advance(HINT_FIRST_MS * 2);
  expect(m.host.querySelector('.nd-card')).toBeNull();
  expect(JSON.parse(storage.getItem(HINTS_KEY) ?? '[]')).not.toContain(INSTALL_CARD);
  click(care);
  await settle(() => m.clock.advanceBy(HINT_FIRST_MS));
  expect(live?.textContent).toBe(en.installHelp.title);
  expect(m.host.querySelector('.nd-card')).not.toBeNull();
  click(care);
  click(byTestId(m.host, 'care-food'));
  expect(m.host.querySelector('.nd-card')).toBeNull();
  await settle(() => {
    m.hud.value = { ...m.hud.value, caption: en.captions.petted.back('Nova') };
  });
  await settle(() => care.click());
  expect(m.host.querySelector('.nd-card')).not.toBeNull();
  expect(live?.textContent).toBe(en.captions.petted.back('Nova'));
});

test('a notice pauses the Home Screen countdown and preserves the card without repeating its title', async () => {
  const storage = seen();
  const m = mount(storage);
  const live = m.host.querySelector('.nd-sr-only[role="status"]');
  m.advance(HINT_FIRST_MS - 1);
  await settle(() => { m.pwa.updateReady.value = true; });
  m.advance(HINT_FIRST_MS * 2);
  expect(m.host.querySelector('.nd-card')).toBeNull();
  expect(JSON.parse(storage.getItem(HINTS_KEY) ?? '[]')).not.toContain(INSTALL_CARD);
  expect(live?.textContent).toBe(en.update.ready);
  act(() => { m.pwa.updateReady.value = false; });
  expect(m.host.querySelector('.nd-card')).toBeNull();
  await settle(() => m.clock.advanceBy(1));
  expect(live?.textContent).toBe(en.installHelp.title);
  const dismiss = m.host.querySelector('.nd-card button') as HTMLButtonElement;
  dismiss.focus();
  await settle(() => { m.pwa.updateReady.value = true; });
  expect(m.host.querySelector('.nd-card')).toBeNull();
  expect(document.activeElement).toBe(byTestId(m.host, 'open-settings'));
  await settle(() => byTestId(m.host, 'update-dismiss').click());
  expect(m.host.querySelector('.nd-card')).not.toBeNull();
  expect(live?.textContent).toBe(en.update.ready);
});

test.each([{ ios: true, standalone: true }, { ios: false, standalone: false }])(
  'omits iPhone help in other contexts (iOS $ios, installed $standalone)', ({ ios, standalone }) => {
    const m = mount(seen(), ios);
    m.pwa.isStandalone = () => standalone;
    expect(firstRunCards(m.pwa)).not.toContain(INSTALL_CARD);
    click(byTestId(m.host, 'open-settings'));
    expect(m.host.querySelector('[data-testid="install-help-open"]')).toBeNull();
  },
);
