// @vitest-environment happy-dom
import { act } from 'preact/test-utils';
import { afterEach, expect, test, vi } from 'vitest';
import { byTestId, click, mountApp, settle } from '../test-harness';
import { SIGN_IN_CALM_MS } from '../hints/signInOffer';
import { HINTS_KEY } from '../storage';
import { MemoryStorage } from '../test-fakes';

let app: ReturnType<typeof mountApp> | null = null;
afterEach(() => {
  app?.unmount();
  app = null;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test('measures the close bar, focused Pet and captions, then watches the room controls again on Back', () => {
  let resize!: () => void;
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) { resize = callback; }
    observe() {}
    disconnect() {}
  });
  let key = 1;
  let caption = 752;
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (this.id === 'app') return new DOMRect(0, 0, 390, 844);
    if (this.matches('.nd-hud')) return new DOMRect(0, 20, 390, 804);
    if (this.matches('.nd-topbar')) return new DOMRect(0, 20, 390, 44);
    if (this.matches('.nd-dog-keys')) return new DOMRect(0, 20, 390, key);
    if (this.matches('.nd-care-area')) return new DOMRect(0, 756, 390, 56);
    if (this.matches('.nd-close-bar')) return new DOMRect(0, 740, 390, 72);
    if (this.matches('.nd-caption')) return new DOMRect(0, caption, 390, 28);
    return new DOMRect();
  });
  const m = app = mountApp();
  const setHudInsets = vi.fn();
  Object.assign(m.actions, { setHudInsets });
  const room = m.hud.value;
  act(() => { m.hud.value = { ...room, closeUp: 'a' }; });
  expect(setHudInsets).toHaveBeenLastCalledWith({ topPx: 20, bottomPx: 104 });
  key = 52;
  caption = 680;
  resize();
  expect(setHudInsets).toHaveBeenLastCalledWith({ topPx: 72, bottomPx: 164 });
  key = 1;
  caption = 716;
  act(() => { m.hud.value = room; });
  expect(setHudInsets).toHaveBeenLastCalledWith({ topPx: 64, bottomPx: 128 });
});

test('measures the live top bar, caption and Care area from the viewport edges', () => {
  let resize!: () => void;
  const observe = vi.fn();
  const disconnect = vi.fn();
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) { resize = callback; }
    observe = observe;
    disconnect = disconnect;
  });
  // The overlay and stage share the viewport. The top and bottom gutters include safe areas.
  let height = 844;
  let top = 8;
  let line = 28;
  let keysHeight = 1;
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (this.id === 'app') return new DOMRect(0, 0, 360, height);
    if (this.matches('.nd-topbar')) return new DOMRect(0, top, 360, 44);
    if (this.matches('.nd-dog-keys')) return new DOMRect(0, top + 52, 360, keysHeight);
    const care = document.querySelector('.nd-care-drawer') ? 150 : 56;
    if (this.matches('.nd-care-area')) return new DOMRect(0, height - 12 - care, 360, care);
    if (this.matches('.nd-caption')) return new DOMRect(0, height - 24 - care - line, 360, line);
    return new DOMRect();
  });

  const m = mountApp();
  app = m;
  const hud = m.hud.value;
  act(() => { m.hud.value = { ...hud, phase: 'loading' }; });
  const setHudInsets = vi.fn();
  Object.assign(m.actions, { setHudInsets });
  act(() => { m.hud.value = hud; });
  for (const selector of ['.nd-hud', '.nd-topbar', '.nd-dog-keys', '.nd-caption', '.nd-care-area']) {
    expect(observe).toHaveBeenCalledWith(m.host.querySelector(selector));
  }
  expect(setHudInsets).toHaveBeenCalledExactlyOnceWith({ topPx: 52, bottomPx: 108 });
  resize();
  expect(setHudInsets).toHaveBeenCalledTimes(1);
  keysHeight = 44;
  resize();
  expect(setHudInsets).toHaveBeenLastCalledWith({ topPx: 104, bottomPx: 108 });
  keysHeight = 1;
  resize();
  expect(setHudInsets).toHaveBeenLastCalledWith({ topPx: 52, bottomPx: 108 });

  click(byTestId(m.host, 'care-open'));
  resize();
  expect(setHudInsets).toHaveBeenLastCalledWith({ topPx: 52, bottomPx: 202 });
  top = 62.25;
  line = 47.5;
  resize();
  expect(setHudInsets).toHaveBeenLastCalledWith({ topPx: 107, bottomPx: 222 });
  height = 720;
  top = 20;
  click(byTestId(m.host, 'care-open'));
  window.dispatchEvent(new Event('resize'));
  expect(setHudInsets).toHaveBeenLastCalledWith({ topPx: 64, bottomPx: 128 });

  disconnect.mockClear();
  act(() => { m.hud.value = { ...hud, phase: 'loading' }; });
  expect(disconnect).toHaveBeenCalledOnce();
  top = 8;
  window.dispatchEvent(new Event('resize'));
  expect(setHudInsets).toHaveBeenCalledTimes(6);
});

test('keeps the room above the guest offer as it arrives, wraps and leaves', async () => {
  let measure!: () => void;
  const observe = vi.fn();
  const unobserve = vi.fn();
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) { measure = callback; }
    observe = observe;
    unobserve = unobserve;
    disconnect = vi.fn();
  });
  let edge = 548;
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (this.id === 'app') return new DOMRect(0, 0, 390, 844);
    if (this.matches('.nd-topbar')) return new DOMRect(0, 8, 390, 44);
    if (this.matches('.nd-care-area')) return new DOMRect(0, 776, 390, 56);
    if (this.matches('.nd-caption')) return new DOMRect(0, 736, 390, 28);
    if (this.matches('.nd-hint-slot')) return new DOMRect(0, edge, 390, 724 - edge);
    return new DOMRect();
  });
  const storage = new MemoryStorage();
  storage.setItem(HINTS_KEY, JSON.stringify(['pet', 'care', 'install-ios']));
  const m = mountApp({ storage });
  app = m;
  const setHudInsets = vi.fn();
  Object.assign(m.actions, { setHudInsets });
  act(() => { m.hud.value = { ...m.hud.value, careMoments: 2 }; });
  await settle(() => m.clock.advanceBy(SIGN_IN_CALM_MS));
  const slot = byTestId(m.host, 'sign-in-card').parentElement;
  expect(observe).toHaveBeenCalledWith(slot);
  expect(setHudInsets).toHaveBeenLastCalledWith({ topPx: 52, bottomPx: 296 });
  edge = 427.25;
  measure();
  expect(setHudInsets).toHaveBeenLastCalledWith({ topPx: 52, bottomPx: 417 });
  click(byTestId(m.host, 'sign-in-card-later'));
  expect(unobserve).toHaveBeenCalledWith(slot);
  expect(setHudInsets).toHaveBeenLastCalledWith({ topPx: 52, bottomPx: 108 });
});

test('a crowded notice waits while the room is arranged, as it does for Care', async () => {
  const m = mountApp();
  app = m;
  act(() => { m.pwa.updateReady.value = true; });
  const notice = m.host.querySelector('.nd-update')!;
  const deferred = () => notice.hasAttribute('data-care-deferred');
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (this.id === 'app') return new DOMRect(0, 0, 340, 844);
    if (this === notice) return new DOMRect(0, 8, 340, 220);
    if (this.matches('.nd-topbar')) return new DOMRect(0, deferred() ? 8 : 240, 340, 44);
    if (this.matches('.nd-care-area')) return new DOMRect(0, 484, 340, 340);
    if (this.matches('.nd-caption')) return new DOMRect(0, 424, 340, 48);
    return new DOMRect();
  });
  const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  act(() => { m.hud.value = { ...m.hud.value, arranging: { stored: [{ item: 'linen-box', count: 1 }], room: [], held: null, note: null } }; });
  await frame();
  expect(deferred()).toBe(true);
  act(() => { m.hud.value = { ...m.hud.value, arranging: null }; });
  await frame();
  expect(deferred()).toBe(false);
});

test('only a crowded Care view defers the same notice and keeps its actions in the tab order', async () => {
  let height = 844;
  const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  const m = mountApp();
  app = m;
  const setHudInsets = vi.fn();
  Object.assign(m.actions, { setHudInsets });
  act(() => { m.pwa.updateReady.value = true; });
  const notice = m.host.querySelector('.nd-update')!;
  const deferred = () => notice.hasAttribute('data-care-deferred');
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (this.id === 'app') return new DOMRect(0, 0, 340, height);
    if (this === notice) return new DOMRect(0, 8, 340, deferred() && notice.contains(document.activeElement) ? 94 : 220);
    if (this.matches('.nd-topbar')) return new DOMRect(0, deferred() ? 8 : 240, 340, 44);
    if (this.matches('.nd-care-area')) return new DOMRect(0, height - 360, 340, 340);
    if (this.matches('.nd-caption')) return new DOMRect(0, height - 420, 340, 48);
    return new DOMRect();
  });
  const care = byTestId(m.host, 'care-open');
  click(care);
  await frame();
  expect(deferred()).toBe(true);
  expect(document.activeElement).toBe(byTestId(m.host, 'care-food'));
  expect(byTestId(m.host, 'apply-update').tabIndex).toBe(0);

  // The focused notice shares its first row with the top bar. Its actions
  // occupy a second row. A resize must not move them under the player.
  byTestId(m.host, 'apply-update').focus();
  window.dispatchEvent(new Event('resize'));
  expect(setHudInsets).toHaveBeenLastCalledWith({ topPx: 102, bottomPx: 420 });
  height = 1200;
  window.dispatchEvent(new Event('resize'));
  await frame();
  expect(deferred()).toBe(true);
  byTestId(m.host, 'care-food').focus();
  window.dispatchEvent(new Event('resize'));
  await frame();
  expect(deferred()).toBe(false);
  height = 844;
  window.dispatchEvent(new Event('resize'));
  await frame();
  expect(deferred()).toBe(true);
  click(care);
  expect(deferred()).toBe(false);
  expect(m.host.querySelector('.nd-update')).toBe(notice);
  expect(m.pwa.updateReady.value).toBe(true);
  expect(m.pwa.applyUpdate).not.toHaveBeenCalled();
});

test.each([
  { width: 340, bar: 60, top: 306, open: 353 },
  { width: 390, bar: 84, top: 248, open: 387 },
])('a crowded notice at $width px waits through a throw and returns after it', async ({ width, bar, top, open }) => {
  const m = mountApp();
  app = m;
  const setHudInsets = vi.fn();
  Object.assign(m.actions, { setHudInsets });
  const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  act(() => { m.pwa.updateReady.value = true; });
  const notice = m.host.querySelector('.nd-update')!;
  const deferred = () => notice.hasAttribute('data-care-deferred');
  const care = byTestId(m.host, 'care-open');
  let bottom = 150;
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (this.id === 'app') return new DOMRect(0, 0, width, 844);
    if (this === notice) return new DOMRect(0, 0, width, top - bar);
    if (this.matches('.nd-topbar')) return new DOMRect(0, (deferred() ? bar : top) - 44, width, 44);
    if (this.matches('.nd-care-area')) return new DOMRect(0, 844 - bottom + 40, width, bottom - 40);
    if (this.matches('.nd-caption')) return new DOMRect(0, 844 - bottom, width, 36);
    return new DOMRect();
  });
  bottom = open;
  click(care);
  await frame();
  expect(deferred()).toBe(true);
  bottom = open - 37;
  click(byTestId(m.host, 'care-toy'));
  window.dispatchEvent(new Event('resize'));
  await frame();
  act(() => { m.hud.value = { ...m.hud.value, tossViewActive: true }; });
  bottom = 150;
  click(byTestId(m.host, 'toy-ball'));
  expect(deferred()).toBe(true);
  await frame();
  expect(deferred()).toBe(true);
  expect(byTestId(m.host, 'apply-update').tabIndex).toBe(0);
  expect(document.activeElement).toBe(care);
  window.dispatchEvent(new Event('resize'));
  expect(setHudInsets).toHaveBeenLastCalledWith({ topPx: bar, bottomPx: open });
  bottom = open;
  click(care);
  await frame();
  act(() => { m.hud.value = { ...m.hud.value, tossViewActive: false }; });
  // Landing with Care still open should not expose the notice for even one frame.
  expect(deferred()).toBe(true);
  await frame();
  expect(deferred()).toBe(true);
  bottom = 150;
  click(care);
  expect(deferred()).toBe(false);
  expect(setHudInsets).toHaveBeenLastCalledWith({ topPx: top, bottomPx: 150 });
  expect(m.host.querySelector('.nd-update')).toBe(notice);
  expect(m.pwa.applyUpdate).not.toHaveBeenCalled();
});

test.each([false, true])('a fold reserves both rows of Care before the next draw, with notice %s', async (withNotice) => {
  const m = mountApp();
  app = m;
  const setHudInsets = vi.fn();
  Object.assign(m.actions, { setHudInsets });
  if (withNotice) act(() => { m.pwa.updateReady.value = true; });
  m.host.querySelector<HTMLElement>('.nd-column')!.style.rowGap = '8px';
  const notice = m.host.querySelector('.nd-update');
  const tall = () => withNotice && !notice?.hasAttribute('data-care-deferred');
  const upper = withNotice ? 194 : 52;
  let width = 736;
  let bottom = 261;
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (this.id === 'app') return new DOMRect(0, 0, width, 844);
    if (this === notice) return new DOMRect(0, 8, width, 134);
    if (this.matches('.nd-topbar')) return new DOMRect(0, tall() ? 150 : 8, width, 44);
    if (this.matches('.nd-care-area')) return new DOMRect(0, 844 - bottom + 68, width - 32, bottom - 68);
    if (this.matches('.nd-care-drawer')) return new DOMRect(0, 0, width - 32, width > 500 ? 103 : 195);
    if (this.matches('.nd-caption')) return new DOMRect(0, 844 - bottom, width, 56);
    return new DOMRect();
  });
  click(byTestId(m.host, 'care-open'));
  click(byTestId(m.host, 'care-toy'));
  act(() => { m.hud.value = { ...m.hud.value, tossViewActive: true }; });
  bottom = 150;
  click(byTestId(m.host, 'toy-ball'));
  expect(setHudInsets).toHaveBeenLastCalledWith({ topPx: upper, bottomPx: 261 });
  width = 340;
  window.dispatchEvent(new Event('resize'));
  expect(setHudInsets).toHaveBeenLastCalledWith({ topPx: 52, bottomPx: 353 });
  // The notice changes outside the resize observer. The cut already has the new fit.
  const reports = setHudInsets.mock.calls.length;
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  if (notice) expect(notice.hasAttribute('data-care-deferred')).toBe(true);
  expect(setHudInsets.mock.calls.length).toBe(reports);
  expect(m.host.querySelector('.nd-care-drawer')).toBeNull();
  expect(document.activeElement).toBe(byTestId(m.host, 'care-open'));
  width = 736;
  window.dispatchEvent(new Event('resize'));
  expect(setHudInsets).toHaveBeenLastCalledWith({ topPx: upper, bottomPx: 261 });
  act(() => { m.hud.value = { ...m.hud.value, tossViewActive: false }; });
  expect(setHudInsets).toHaveBeenLastCalledWith({ topPx: upper, bottomPx: 150 });
});

test('the visual caption waits for each taller drawer while the live announcement stays immediate', async () => {
  const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  let height = 56;
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (this.id === 'app') return new DOMRect(0, 0, 320, 844);
    if (this.matches('.nd-care-area')) return new DOMRect(0, 800 - height, 320, height);
    if (this.matches('.nd-caption')) return new DOMRect(0, 720 - height, 320, 72);
    return new DOMRect();
  });
  const m = mountApp();
  app = m;
  const line = m.host.querySelector('.nd-caption')!;
  const lift = () => line.getAttribute('data-lifted');
  const say = async (text: string) => {
    act(() => { m.hud.value = { ...m.hud.value, caption: text }; });
    await Promise.resolve();
    expect(line.textContent).toBe(text);
    expect(m.host.querySelector('[role="status"]')?.textContent).toBe(text);
  };
  const resize = () => window.dispatchEvent(new Event('resize'));
  await say('A quiet moment.');
  height = 190;
  click(byTestId(m.host, 'care-open'));
  expect(lift()).toBe('layout');
  await frame();
  expect(lift()).toBe('layout');
  await frame();
  expect(lift()).toBe('tall');

  // A different caption does not restart the wait. A taller picker does.
  await say('A little stretch.');
  resize();
  expect(lift()).toBe('tall');
  click(byTestId(m.host, 'care-toy'));
  height = 308;
  resize();
  expect(lift()).toBe('layout');
  await frame();
  await say('Ready to play.');
  await frame();
  expect(lift()).toBe('toy');
  expect(document.activeElement).toBe(byTestId(m.host, 'toy-ball'));
  click(byTestId(m.host, 'care-back'));
  height = 190;
  resize();
  expect(lift()).toBe('toy');
  click(byTestId(m.host, 'care-open'));
  expect(lift()).toBeNull();

  // Closing before the next draw also clears a pending reveal.
  height = 150;
  click(byTestId(m.host, 'care-open'));
  expect(lift()).toBe('layout');
  click(byTestId(m.host, 'care-open'));
  await frame();
  await frame();
  expect(lift()).toBeNull();
});

test('a late notice and its replacement return as soon as they fit while Food stays open', async () => {
  const watched = new Map<Element, () => void>();
  vi.stubGlobal('ResizeObserver', class {
    constructor(private readonly resize: () => void) {}
    observe(element: Element) { watched.set(element, this.resize); }
    unobserve(element: Element) { watched.delete(element); }
    disconnect() { watched.clear(); }
  });
  const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  const m = mountApp();
  app = m;
  const setHudInsets = vi.fn();
  Object.assign(m.actions, { setHudInsets });
  const column = m.host.querySelector<HTMLElement>('.nd-column')!;
  column.style.rowGap = '12px';
  // 340 × 780 with 24px above and 34px below. A full notice leaves 290px of
  // scene and the shorter update leaves 338px. The rest of the layout stays still.
  let noticeHeight = 166;
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (this.id === 'app') return new DOMRect(0, 0, 340, 780);
    if (this.matches('.nd-update')) return new DOMRect(0, 32, 340, noticeHeight);
    if (this.matches('.nd-topbar')) {
      const visible = column.querySelector('.nd-update:not([data-care-deferred])');
      return new DOMRect(0, visible ? 44 + noticeHeight : 32, 340, 44);
    }
    if (this.matches('.nd-care-area')) return new DOMRect(0, 584, 340, 150);
    if (this.matches('.nd-caption')) return new DOMRect(0, 544, 340, 28);
    return new DOMRect();
  });

  click(byTestId(m.host, 'care-open'));
  click(byTestId(m.host, 'care-food'));
  const focus = document.activeElement;
  act(() => {
    m.saveStorage.status.value = 'unavailable';
    m.saveStorage.unavailableReason.value = 'unavailable';
    m.saveStorage.hasUnsavedChanges.value = true;
  });
  const storage = byTestId(m.host, 'storage-notice');
  await vi.waitFor(() => expect(storage.hasAttribute('data-care-deferred')).toBe(true));
  expect(watched.has(storage)).toBe(true);

  // Replacing a notice with another of the same height need not resize the HUD.
  act(() => { m.pwa.updateReady.value = true; });
  const update = byTestId(m.host, 'update-notice');
  await vi.waitFor(() => expect(update.hasAttribute('data-care-deferred')).toBe(true));
  expect(watched.has(storage)).toBe(false);
  expect(storage.hasAttribute('data-care-deferred')).toBe(false);
  expect(watched.has(update)).toBe(true);

  act(() => {
    m.saveStorage.status.value = 'saved';
    m.saveStorage.unavailableReason.value = null;
    m.saveStorage.hasUnsavedChanges.value = false;
  });
  noticeHeight = 118;
  watched.get(update)!();
  await frame();
  expect(update.hasAttribute('data-care-deferred')).toBe(false);
  expect(setHudInsets).toHaveBeenLastCalledWith({ topPx: 206, bottomPx: 236 });
  const count = setHudInsets.mock.calls.length;
  watched.get(update)!();
  await frame();
  expect(setHudInsets).toHaveBeenCalledTimes(count);
  expect(document.activeElement).toBe(focus);
  click(byTestId(m.host, 'care-open'));
  expect(watched.has(update)).toBe(false);
});
