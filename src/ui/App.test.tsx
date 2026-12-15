// @vitest-environment happy-dom
import { act } from 'preact/test-utils';
import { afterEach, describe, expect, test } from 'vitest';
import { FOOD_IDS, TOY_IDS } from '../game/ids';
import { en } from '../strings/en';
import { HINT_FIRST_MS, HINT_GAP_MS, HINT_SHOWN_MS } from './hints/sequence';
import { HINTS_KEY } from './storage';
import { MemoryStorage } from './test-fakes';
import { byTestId, click, dogChip, mountApp, readyHud, settle } from './test-harness';
import type { HudModel } from './types';

type Mounted = ReturnType<typeof mountApp>;
let app: Mounted | null = null;

afterEach(() => {
  app?.unmount();
  app = null;
});

function mount(options: Parameters<typeof mountApp>[0] = {}): Mounted {
  app = mountApp(options);
  return app;
}

const loading = (progress: number): HudModel => ({ phase: 'loading', progress, dogs: [], roster: [], caption: null });

describe('phases', () => {
  test('the host carries the HudModel phase as data-phase', () => {
    const m = mount({ hud: { ...loading(0), phase: 'booting' } });
    expect(m.host.dataset.phase).toBe('booting');
    for (const next of [loading(0.5), readyHud([dogChip('a', 'Nova')]), { ...loading(0), phase: 'retry' as const }]) {
      act(() => {
        m.hud.value = next;
      });
      expect(m.host.dataset.phase).toBe(next.phase);
    }
  });

  test('loading is calm: words and a bar that follows progress, no spinner', () => {
    const m = mount({ hud: loading(0.42) });
    const bar = m.host.querySelector('[role="progressbar"]');
    expect(bar?.getAttribute('aria-valuenow')).toBe('42');
    expect(m.host.textContent).toContain(en.loading.title);
    expect(m.host.textContent).toContain('42%');
    expect(m.host.querySelector('[data-testid^="care-"]')).toBeNull();
    act(() => {
      m.hud.value = loading(1.7);
    });
    expect(bar?.getAttribute('aria-valuenow')).toBe('100');
  });

  test('retry is calm and Try again asks the shell to load again', () => {
    const m = mount({ hud: { ...loading(0), phase: 'retry' } });
    expect(m.host.textContent).toContain(en.retry.body);
    const button = Array.from(m.host.querySelectorAll('button')).find((b) => b.textContent === en.retry.action);
    expect(document.activeElement).toBe(button);
    click(button as HTMLButtonElement);
    expect(m.actions.retryLoad).toHaveBeenCalledOnce();
  });

  test('neither loading nor retry ever shows a dog chip', () => {
    for (const hud of [loading(0.9), { ...loading(0), phase: 'retry' as const }]) {
      const m = mount({ hud: { ...hud, dogs: [dogChip('a', 'Nova')], roster: [{ id: 'a', name: 'Nova' }] } });
      expect(m.host.querySelector('[data-testid^="dog-chip-"]')).toBeNull();
      m.unmount();
      app = null;
    }
  });
});

describe('the care tray', () => {
  test('has the four labelled buttons', () => {
    const m = mount();
    expect(['food', 'water', 'toy', 'call'].map((id) => byTestId(m.host, `care-${id}`).textContent)).toEqual([
      en.care.food, en.care.water, en.care.toy, en.care.call,
    ]);
  });

  test('water serves at once', () => {
    const m = mount();
    click(byTestId(m.host, 'care-water'));
    expect(m.actions.serveWater).toHaveBeenCalledOnce();
  });

  test('call calls every dog at home', () => {
    const m = mount({ hud: readyHud([dogChip('a', 'Nova'), dogChip('b', 'Juniper'), dogChip('c', 'Basil')]) });
    click(byTestId(m.host, 'care-call'));
    expect(m.actions.call.mock.calls).toEqual([['a'], ['b'], ['c']]);
  });

  test('food opens a picker of the four foods; choosing one serves it and closes the picker', () => {
    const m = mount();
    const food = byTestId(m.host, 'care-food');
    expect(food.getAttribute('aria-expanded')).toBe('false');
    click(food);
    expect(food.getAttribute('aria-expanded')).toBe('true');
    const options = Array.from(m.host.querySelectorAll<HTMLButtonElement>('#nd-food-picker [data-choice]'));
    expect(options.map((o) => o.dataset.choice)).toEqual([...FOOD_IDS]);
    expect(document.activeElement).toBe(options[0]);
    click(options.find((o) => o.dataset.choice === 'salmon') as HTMLButtonElement);
    expect(m.actions.serveFood).toHaveBeenCalledExactlyOnceWith('salmon');
    expect(m.host.querySelector('#nd-food-picker')).toBeNull();
    expect(document.activeElement).toBe(food);
  });

  test('toy opens a picker of the toys; choosing one tosses it', () => {
    const m = mount();
    click(byTestId(m.host, 'care-toy'));
    const options = Array.from(m.host.querySelectorAll<HTMLButtonElement>('#nd-toy-picker [data-choice]'));
    expect(options.map((o) => o.dataset.choice)).toEqual([...TOY_IDS]);
    click(options.find((o) => o.dataset.choice === 'rope') as HTMLButtonElement);
    expect(m.actions.tossToy).toHaveBeenCalledExactlyOnceWith('rope');
  });

  test('a picker closes with Escape or a second tap, serving nothing', () => {
    const m = mount();
    click(byTestId(m.host, 'care-food'));
    act(() => {
      m.host.querySelector('#nd-food-picker button')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(m.host.querySelector('#nd-food-picker')).toBeNull();
    click(byTestId(m.host, 'care-toy'));
    click(byTestId(m.host, 'care-toy'));
    expect(m.host.querySelector('#nd-toy-picker')).toBeNull();
    expect(m.actions.serveFood).not.toHaveBeenCalled();
    expect(m.actions.tossToy).not.toHaveBeenCalled();
  });
});

describe('captions', () => {
  test('a caption shows on the caption line and is read once by the live region', async () => {
    const m = mount();
    const line = 'Nova comes over to say hello.';
    await settle(() => {
      m.hud.value = { ...m.hud.value, caption: line };
    });
    expect(m.host.querySelector('.nd-caption')?.textContent).toBe(line);
    expect(m.host.querySelector('.nd-caption')?.getAttribute('aria-hidden')).toBe('true');
    expect(m.host.querySelector('.nd-sr-only[role="status"]')?.textContent).toBe(line);
  });
});

describe('update ready', () => {
  test('a gentle bar appears; Refresh applies the update and Later hides it', () => {
    const m = mount();
    expect(m.host.querySelector('[data-testid="apply-update"]')).toBeNull();
    act(() => {
      m.pwa.updateReady.value = true;
    });
    expect(m.host.textContent).toContain(en.update.ready);
    click(byTestId(m.host, 'apply-update'));
    expect(m.pwa.applyUpdate).toHaveBeenCalledOnce();
    const later = Array.from(m.host.querySelectorAll('button')).find((b) => b.textContent === en.update.later);
    click(later as HTMLButtonElement);
    expect(m.host.querySelector('[data-testid="apply-update"]')).toBeNull();
  });

  test('it is offered while loading too', () => {
    const m = mount({ hud: loading(0.3) });
    act(() => {
      m.pwa.updateReady.value = true;
    });
    expect(m.host.querySelector('[data-testid="apply-update"]')).not.toBeNull();
  });
});

describe('rotate back', () => {
  test('a phone held sideways sees the calm note until it is upright again', () => {
    const m = mount({ sideways: true });
    const overlay = byTestId(m.host, 'rotate-overlay') as HTMLDialogElement;
    expect(overlay.open).toBe(true);
    expect(overlay.textContent).toContain(en.rotate.body);
    act(() => m.media.set(false));
    expect(m.host.querySelector('[data-testid="rotate-overlay"]')).toBeNull();
  });

  test('upright phones and desktops never see it', () => {
    const m = mount();
    expect(m.host.querySelector('[data-testid="rotate-overlay"]')).toBeNull();
  });
});

describe('first-run hints', () => {
  const hint = (m: Mounted) => m.host.querySelector('.nd-hint')?.textContent ?? null;

  test('one at a time, and touching the scene hides the petting hint', () => {
    const m = mount();
    expect(hint(m)).toBeNull();
    m.advance(HINT_FIRST_MS);
    expect(hint(m)).toBe(en.hints.pet);
    const stage = document.createElement('canvas');
    document.body.append(stage);
    act(() => {
      stage.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    });
    stage.remove();
    expect(hint(m)).toBeNull();
    m.advance(HINT_GAP_MS);
    expect(hint(m)).toBe(en.hints.food);
    click(byTestId(m.host, 'care-food'));
    expect(hint(m)).toBeNull();
    m.advance(HINT_GAP_MS);
    expect(hint(m)).toBe(en.hints.call);
    click(byTestId(m.host, 'dog-chip-a'));
    expect(hint(m)).toBeNull();
    expect(JSON.parse(m.storage.getItem(HINTS_KEY) ?? '[]')).toEqual(['pet', 'food', 'call']);
  });

  test('hints wait while Settings is open, then carry on', () => {
    const m = mount();
    click(byTestId(m.host, 'open-settings'));
    m.advance(HINT_FIRST_MS * 4);
    expect(hint(m)).toBeNull();
    click(m.host.querySelector(`[aria-label="${en.settings.close}"]`) as HTMLElement);
    m.advance(HINT_FIRST_MS);
    expect(hint(m)).toBe(en.hints.pet);
  });

  test('hints wait while the phone is sideways', () => {
    const m = mount({ sideways: true });
    m.advance(HINT_FIRST_MS * 4);
    expect(hint(m)).toBeNull();
    act(() => m.media.set(false));
    m.advance(HINT_FIRST_MS);
    expect(hint(m)).toBe(en.hints.pet);
  });

  test('a hint left alone steps aside after a while', () => {
    const m = mount();
    m.advance(HINT_FIRST_MS);
    expect(hint(m)).toBe(en.hints.pet);
    m.advance(HINT_SHOWN_MS);
    expect(hint(m)).toBeNull();
  });

  test('a device that has seen them all sees none', () => {
    const storage = new MemoryStorage();
    storage.setItem(HINTS_KEY, JSON.stringify(['pet', 'food', 'call']));
    const m = mount({ storage });
    m.advance(60_000);
    expect(hint(m)).toBeNull();
  });

  test('iPhone Safari gets the Home Screen card once, after the hints', () => {
    const storage = new MemoryStorage();
    storage.setItem(HINTS_KEY, JSON.stringify(['pet', 'food', 'call']));
    const m = mount({ storage, ios: true });
    m.advance(HINT_FIRST_MS);
    const card = m.host.querySelector('.nd-card');
    expect(card?.textContent).toContain(en.installHelp.add);
    m.advance(HINT_SHOWN_MS * 5);
    const gotIt = Array.from(m.host.querySelectorAll('button')).find((b) => b.textContent === en.installHelp.dismiss);
    click(gotIt as HTMLButtonElement);
    expect(m.host.querySelector('.nd-card')).toBeNull();
    expect(JSON.parse(m.storage.getItem(HINTS_KEY) ?? '[]')).toContain('install-ios');
  });
});
