// @vitest-environment happy-dom
import { act } from 'preact/test-utils';
import { afterEach, expect, test, vi } from 'vitest';
import { en } from '../../strings/en';
import { byTestId, click, dogChip, mountApp, readyHud } from '../test-harness';

const plain = dogChip('a', 'Nova');
const dressed = dogChip('b', 'Juniper', {
  outfit: 'everyday',
  outfits: [
    { id: 'none', labelKey: 'outfit.none', render: {} },
    { id: 'everyday', labelKey: 'outfit.everyday', render: {} },
    { id: 'winter', labelKey: 'outfit.winter', render: {} },
  ],
});
const room = readyHud([plain, dressed], { features: { 'home.closeUp': 'close-up' } });
const close = { ...room, closeUp: dressed.id };
let app: ReturnType<typeof mountApp>;
afterEach(() => {
  app?.unmount();
  vi.restoreAllMocks();
});

function escape() {
  const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
  act(() => { document.activeElement!.dispatchEvent(event); });
  expect(event.defaultPrevented).toBe(true);
}

test('only the selected pack with outfits gets a named Wardrobe button', () => {
  const m = app = mountApp({ hud: { ...close, closeUp: plain.id } });
  const icon = () => m.host.querySelector('[data-testid="close-up-wardrobe"]');
  expect(icon()).toBeNull();
  act(() => { m.hud.value = close; });
  expect(icon()?.getAttribute('aria-label')).toBe(en.outfits.title);
  expect(icon()?.getAttribute('title')).toBe(en.outfits.title);
  expect(icon()?.textContent).toBe('');
  expect(icon()?.querySelectorAll('svg[aria-hidden="true"]')).toHaveLength(2);
  click(icon()!);
  act(() => { m.hud.value = { ...close, closeUp: plain.id }; });
  expect(icon()).toBeNull();
  expect(m.host.querySelector('.nd-picker')).toBeNull();
  act(() => { m.hud.value = close; });
  expect(icon()).toBeTruthy();
});

test('the inline picker reflects the pack, saves one choice and stays with the subject', () => {
  const m = app = mountApp({ hud: close });
  click(byTestId(m.host, 'close-up-wardrobe'));
  const choices = () => Array.from(m.host.querySelectorAll('.nd-close-bar [aria-pressed]'));
  expect(m.host.querySelector('[data-testid="close-up-back"], [data-testid="close-up-wardrobe"], [role="dialog"]')).toBeNull();
  expect(choices().map(el => el.textContent)).toEqual(['Follow the seasons', 'No outfit', 'Everyday', 'Winter']);
  expect(choices().map(el => el.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'true', 'false']);
  const checked = () => choices().filter(el => el.querySelector('svg[aria-hidden="true"]'));
  expect(checked()).toEqual([choices()[2]]);
  click(choices()[3]);
  expect(m.actions.setOutfit).toHaveBeenCalledExactlyOnceWith(dressed.id, 'winter');
  act(() => { m.hud.value = { ...close, dogs: [plain, { ...dressed, outfit: 'winter' }] }; });
  expect(checked()).toEqual([choices()[3]]);
  expect(choices()[3].getAttribute('aria-pressed')).toBe('true');
  expect(m.actions.leaveCloseUp).not.toHaveBeenCalled();
  expect(m.hud.value.closeUp).toBe(dressed.id);
});

test('a tall picker reserves room before lifting a caption already on screen', async () => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (this.id === 'app') return new DOMRect(0, 0, 320, 640);
    const height = document.querySelector('.nd-wardrobe') ? 242 : 56;
    if (this.matches('.nd-close-bar')) return new DOMRect(0, 628 - height, 320, height);
    if (this.matches('.nd-caption')) return new DOMRect(0, 522 - height, 320, 94);
    return new DOMRect();
  });
  const m = app = mountApp({ hud: { ...close, caption: 'A quiet moment.' } });
  const line = m.host.querySelector('.nd-caption')!;
  const setHudInsets = vi.fn();
  Object.assign(m.actions, { setHudInsets });
  click(byTestId(m.host, 'close-up-wardrobe'));
  window.dispatchEvent(new Event('resize'));
  expect(setHudInsets).toHaveBeenLastCalledWith({ topPx: 0, bottomPx: 360 });
  expect(line.getAttribute('data-lifted')).toBe('layout');
  await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  expect(line.getAttribute('data-lifted')).toBe('tall');
  expect(m.host.querySelector('[role="status"]')?.textContent).toBe('A quiet moment.');
  escape();
  expect(line.hasAttribute('data-lifted')).toBe(false);
});

test.each(['Back', 'Escape'])('%s goes from choices to the icon, then to the keyboard opener', (exit) => {
  const m = app = mountApp({ hud: room });
  const key = () => byTestId(m.host, 'dog-close-up-b');
  const wardrobe = () => byTestId(m.host, 'close-up-wardrobe');
  expect(byTestId(m.host, 'dog-close-up-a').textContent).toContain(plain.name);
  expect(key().textContent).toContain(dressed.name);
  m.actions.enterCloseUp.mockImplementation((dog) => { m.hud.value = { ...room, closeUp: dog }; });
  m.actions.leaveCloseUp.mockImplementation(() => { m.hud.value = room; });
  key().focus();
  click(key());
  expect(m.actions.enterCloseUp).toHaveBeenCalledExactlyOnceWith(dressed.id);
  expect(m.actions.pet).not.toHaveBeenCalled();
  expect(document.activeElement).toBe(byTestId(m.host, 'close-up-back'));
  wardrobe().focus();
  click(wardrobe());
  expect(document.activeElement).toBe(byTestId(m.host, 'wardrobe-seasonal'));
  if (exit === 'Escape') escape();
  else click(byTestId(m.host, 'wardrobe-back'));
  expect(document.activeElement).toBe(wardrobe());
  expect(m.actions.leaveCloseUp).not.toHaveBeenCalled();
  if (exit === 'Escape') escape();
  else click(byTestId(m.host, 'close-up-back'));
  expect(m.actions.leaveCloseUp).toHaveBeenCalledOnce();
  expect(document.activeElement).toBe(key());
});

test.each(['close-up', 'close-up-expressions', 'room'] as const)('Wardrobe has just one home with %s', (mode) => {
  const m = app = mountApp({ hud: { ...room, features: { 'home.closeUp': mode } } });
  expect(m.host.querySelectorAll('[data-testid^="dog-close-up-"]')).toHaveLength(mode === 'room' ? 0 : 2);
  click(byTestId(m.host, 'open-settings'));
  expect(!!m.host.querySelector('[data-testid="settings-wardrobe"]')).toBe(mode === 'room');
});
