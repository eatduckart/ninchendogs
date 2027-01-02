// @vitest-environment happy-dom
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { FOOD_IDS, TOY_IDS } from '../game/ids';
import { en } from '../strings/en';
import { HINT_FIRST_MS, HINT_GAP_MS, HINT_SHOWN_MS } from './hints/sequence';
import { HINTS_KEY } from './storage';
import { MemoryStorage } from './test-fakes';
import { byTestId, click, dogChip, fakeActions, mountApp, readyHud, settle } from './test-harness';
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

/** A pointer going down on the 3D stage (a canvas), as a stroke or a tap on a dog begins. */
function touchStage(): void {
  const stage = document.createElement('canvas');
  document.body.append(stage);
  act(() => {
    stage.dispatchEvent(new Event('pointerdown', { bubbles: true }));
  });
  stage.remove();
}

const loading = (progress: number): HudModel => ({ phase: 'loading', progress, dogs: [], roster: [], closeUp: null, waterLevel: null, caption: null, careMoments: 0 });

test('the UI test actions leave a purchase unaccepted by default', () => {
  const { actions } = fakeActions();
  expect(actions.buyPiece({ id: 'book-stack', price: 3, owned: 1, visit: 2 })).toBe(false);
});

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

  test('neither loading nor retry ever shows a dog or the Care button', () => {
    for (const hud of [loading(0.9), { ...loading(0), phase: 'retry' as const }]) {
      const m = mount({ hud: { ...hud, dogs: [dogChip('a', 'Nova')], roster: [{ id: 'a', name: 'Nova', mark: null }] } });
      expect(m.host.querySelector('[data-testid^="dog-pet-"], [data-testid^="dog-call-"], [data-testid="care-open"]')).toBeNull();
      m.unmount();
      app = null;
    }
  });
});

describe('a closer look', () => {
  const room = readyHud([dogChip('a', 'Nova'), dogChip('b', 'Juniper')], { features: { 'home.closeUp': 'close-up' } });
  const close = { ...room, closeUp: 'b' };
  /** The page out of sight while `run` goes on. */
  const hiddenFor = (run: () => void) => {
    const hidden = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    try {
      act(() => { document.dispatchEvent(new Event('visibilitychange')); });
      run();
    } finally {
      hidden.mockRestore();
    }
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
  };

  test('Back replaces room controls, with the selected Pet key and captions still available', () => {
    const m = mount({ hud: { ...close, caption: 'A soft sound.' } });
    expect(m.host.querySelector('.nd-topbar, .nd-care-area')).toBeNull();
    expect(m.host.querySelector('.nd-caption')?.textContent).toBe('A soft sound.');
    expect(Array.from(m.host.querySelectorAll('.nd-hud button'), el => el.getAttribute('data-testid')))
      .toEqual(['dog-pet-b', 'close-up-back']);
    const back = byTestId(m.host, 'close-up-back');
    expect(back.textContent).toBe('');
    expect(back.getAttribute('aria-label')).toBe(en.care.back);
    expect(back.querySelectorAll('svg[aria-hidden=true]')).toHaveLength(2);
    click(byTestId(m.host, 'dog-pet-b'));
    expect(m.actions.pet).toHaveBeenCalledExactlyOnceWith('b');
    click(back);
    expect(m.actions.leaveCloseUp).toHaveBeenCalledOnce();
  });

  test('the keyboard goes from Pet to Back and returns to that same dog after Escape', () => {
    const m = mount({ hud: room });
    const pet = byTestId(m.host, 'dog-pet-b');
    pet.focus();
    m.actions.pet.mockImplementation(() => { m.hud.value = close; });
    m.actions.leaveCloseUp.mockImplementation(() => { m.hud.value = room; });
    click(pet);
    const back = byTestId(m.host, 'close-up-back');
    expect(document.activeElement).toBe(back);
    const escape = () => new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    const handled = escape();
    handled.preventDefault();
    act(() => { back.dispatchEvent(handled); });
    expect(m.actions.leaveCloseUp).not.toHaveBeenCalled();
    act(() => { back.dispatchEvent(escape()); });
    expect(m.actions.leaveCloseUp).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(byTestId(m.host, 'dog-pet-b'));
    expect(byTestId(m.host, 'care-open')).toBeTruthy();
  });

  test('an immediate Escape as Back receives focus returns to the same Pet key', () => {
    const m = mount({ hud: room });
    const pet = byTestId(m.host, 'dog-pet-b');
    pet.focus();
    m.actions.pet.mockImplementation(() => { m.hud.value = close; });
    m.actions.leaveCloseUp.mockImplementation(() => { m.hud.value = room; });
    // A second key can arrive before the passive effects of entry run.
    m.host.addEventListener('focusin', (event) => {
      const button = event.target as HTMLElement;
      if (button.dataset.testid === 'close-up-back') {
        button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      }
    }, { once: true });
    click(pet);
    expect(m.actions.leaveCloseUp).toHaveBeenCalledOnce();
    expect(document.activeElement === pet).toBe(true);
  });

  test('Back pressed from the keyboard after coming closer with a tap hands the focus on, and a tap beside the dog leaves it alone', () => {
    const m = mount({ hud: close });
    m.actions.leaveCloseUp.mockImplementation(() => { m.hud.value = room; });
    byTestId(m.host, 'close-up-back').focus();
    click(byTestId(m.host, 'close-up-back'));
    expect(document.activeElement).toBe(byTestId(m.host, 'open-settings'));
    byTestId(m.host, 'open-settings').blur();
    act(() => { m.hud.value = close; });
    act(() => { m.hud.value = room; });
    expect(document.activeElement).toBe(document.body);
    // Escape with the focus on Back is the same way out.
    act(() => { m.hud.value = close; });
    byTestId(m.host, 'close-up-back').focus();
    act(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); });
    expect(document.activeElement).toBe(byTestId(m.host, 'open-settings'));
  });

  test('a floor touch leaves the new hint up, entry completes it and the next hint waits for Back', () => {
    const m = mount({ hud: room });
    m.advance(HINT_FIRST_MS);
    const line = () => m.host.querySelector('.nd-hint')?.textContent;
    expect(line()).toMatch(/^Tap a dog .*stroke slowly/);
    touchStage();
    expect(line()).toBe(en.hud.closeUpHint);
    act(() => { m.hud.value = close; });
    m.advance(HINT_SHOWN_MS * 4);
    expect(line()).toBeUndefined();
    act(() => { m.hud.value = room; });
    m.advance(HINT_GAP_MS);
    expect(line()).toBe(en.hints.care);
  });

  test('an update and the storage line still show there, and can be answered', () => {
    const m = mount({ hud: close, saveStorage: { status: 'unavailable', unavailableReason: 'unavailable' } });
    expect(byTestId(m.host, 'storage-notice')).toBeTruthy();
    act(() => { m.pwa.updateReady.value = true; });
    byTestId(m.host, 'update-dismiss').focus();
    click(byTestId(m.host, 'update-dismiss'));
    expect(byTestId(m.host, 'storage-notice')).toBeTruthy();
    expect(m.hud.value.closeUp).toBe('b');
    byTestId(m.host, 'storage-dismiss').focus();
    click(byTestId(m.host, 'storage-dismiss'));
    expect(m.host.querySelector('.nd-update')).toBeNull();
    expect(document.activeElement).toBe(byTestId(m.host, 'close-up-back'));
  });

  test('the first close visit says once how to get back', () => {
    const storage = new MemoryStorage();
    const m = mount({ hud: close, storage });
    const line = () => m.host.querySelector('.nd-hint')?.textContent;
    expect(line()).toBe(en.hud.closeUpReturn);
    // A first visit too short to read it: it is there the next time.
    m.advance(HINT_SHOWN_MS / 2);
    act(() => { m.hud.value = room; });
    act(() => { m.hud.value = close; });
    expect(line()).toBe(en.hud.closeUpReturn);
    m.advance(HINT_SHOWN_MS);
    expect(line()).toBeUndefined();
    act(() => { m.hud.value = room; });
    act(() => { m.hud.value = close; });
    expect(line()).toBeUndefined();
    app?.unmount();
    // Nobody reads it while the page is hidden: it keeps its full time for afterwards.
    const unread = new MemoryStorage(), hidden = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    const away = mount({ hud: close, storage: unread });
    away.advance(HINT_SHOWN_MS * 3);
    hidden.mockRestore();
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(away.host.querySelector('.nd-hint')?.textContent).toBe(en.hud.closeUpReturn);
    away.advance(HINT_SHOWN_MS);
    expect(away.host.querySelector('.nd-hint')).toBeNull();
    app?.unmount();
    const again = mount({ hud: close, storage });
    expect(again.host.querySelector('.nd-hint')).toBeNull();
  });

  test('the line about the way back is read out once, and a pause keeps the time it has had', async () => {
    const m = mount({ hud: close, storage: new MemoryStorage() });
    const line = () => m.host.querySelector('.nd-hint')?.textContent, live = m.host.querySelector('.nd-sr-only[role="status"]')!;
    const readOut = async () => { await Promise.resolve(); const text = live.textContent; live.textContent = ''; return text; };
    expect(await readOut()).toBe(en.hud.closeUpReturn);
    // Hidden for a while, half-way through.
    m.advance(HINT_SHOWN_MS / 2);
    hiddenFor(() => {
      m.advance(HINT_SHOWN_MS * 2);
      expect(line()).toBe(en.hud.closeUpReturn);
    });
    m.advance(HINT_SHOWN_MS / 2 - 100);
    expect(line()).toBe(en.hud.closeUpReturn);
    // Another short visit shows it again, in silence.
    act(() => { m.hud.value = room; });
    act(() => { m.hud.value = close; });
    expect(line()).toBe(en.hud.closeUpReturn);
    expect(await readOut()).toBe('');
    act(() => { m.hud.value = room; });
    act(() => { m.hud.value = close; });
    m.advance(HINT_SHOWN_MS / 2);
    hiddenFor(() => { m.advance(HINT_SHOWN_MS); });
    m.advance(HINT_SHOWN_MS / 2);
    expect(line()).toBeUndefined();
  });

  test('the line about the way back stops its time as the page hides, before the page can come to rest', async () => {
    const m = mount({ hud: close });
    const line = () => m.host.querySelector('.nd-hint')?.textContent;
    m.advance(1000);
    const hidden = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    try {
      // As a browser does it: the page is drawn again at once, and there is no next frame to run anything after it.
      document.dispatchEvent(new Event('visibilitychange'));
      for (let i = 0; i < 5; i++) await Promise.resolve();
      m.advance(HINT_SHOWN_MS * 2);
      expect(line()).toBe(en.hud.closeUpReturn);
    } finally {
      hidden.mockRestore();
    }
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    m.advance(HINT_SHOWN_MS - 1100);
    expect(line()).toBe(en.hud.closeUpReturn);
    m.advance(200);
    expect(line()).toBeUndefined();
  });

  describe("the phone's own way back", () => {
    beforeEach(() => {
      vi.useFakeTimers();
      history.replaceState(null, '');
    });
    afterEach(() => { vi.useRealTimers(); });
    /** A step back, as the browser makes it: the step before is the page's own. */
    const stepBack = () => act(() => {
      history.replaceState(null, '');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });

    test('returns to the room, and a quiet moment after Back no step is left behind', () => {
      const m = mount({ hud: room });
      m.actions.leaveCloseUp.mockImplementation(() => { m.hud.value = room; });
      const back = vi.spyOn(history, 'back').mockImplementation(() => undefined);
      act(() => { m.hud.value = close; });
      expect(history.state?.ndLayer).toBe(true);
      stepBack();
      expect(m.hud.value.closeUp).toBeNull();
      vi.advanceTimersByTime(5000);
      expect(back).not.toHaveBeenCalled();
      act(() => { m.hud.value = close; });
      click(byTestId(m.host, 'close-up-back'));
      expect(back).not.toHaveBeenCalled();
      vi.advanceTimersByTime(5000);
      expect(back).toHaveBeenCalledOnce();
      stepBack();
      expect(m.actions.leaveCloseUp).toHaveBeenCalledTimes(2);
    });

    test('coming closer again soon keeps the one step there is', () => {
      const m = mount({ hud: close });
      m.actions.leaveCloseUp.mockImplementation(() => { m.hud.value = room; });
      const push = vi.spyOn(history, 'pushState'), back = vi.spyOn(history, 'back').mockImplementation(() => undefined);
      act(() => { m.hud.value = room; });
      vi.advanceTimersByTime(300);
      act(() => { m.hud.value = close; });
      vi.advanceTimersByTime(5000);
      expect(push).not.toHaveBeenCalled();
      expect(back).not.toHaveBeenCalled();
      stepBack();
      expect(m.hud.value.closeUp).toBeNull();
    });

    test('a page that begins to load again soon after Back is left to it, and a later visit tidies up as before', () => {
      const m = mount({ hud: close });
      m.actions.leaveCloseUp.mockImplementation(() => { m.hud.value = room; });
      const back = vi.spyOn(history, 'back').mockImplementation(() => undefined);
      click(byTestId(m.host, 'close-up-back'));
      vi.advanceTimersByTime(1400);
      window.dispatchEvent(new Event('beforeunload'));
      vi.advanceTimersByTime(5000);
      // A step back now would call the new load off.
      expect(back).not.toHaveBeenCalled();
      act(() => { m.hud.value = close; });
      click(byTestId(m.host, 'close-up-back'));
      vi.advanceTimersByTime(5000);
      expect(back).toHaveBeenCalledOnce();
      stepBack();
    });

    test('coming closer while the old step is on its way out stays close and gets its own', () => {
      const m = mount({ hud: close });
      m.actions.leaveCloseUp.mockImplementation(() => { m.hud.value = room; });
      vi.spyOn(history, 'back').mockImplementation(() => undefined);
      act(() => { m.hud.value = room; });
      vi.advanceTimersByTime(5000);
      act(() => { m.hud.value = close; });
      stepBack();
      expect(m.hud.value.closeUp).toBe('b');
      expect(history.state?.ndLayer).toBe(true);
      stepBack();
      expect(m.hud.value.closeUp).toBeNull();
    });
  });
});

describe('the home screen', () => {
  test('shows only the wordmark, Settings and Care: no chip, name, panel or want on screen', () => {
    const m = mount({ hud: readyHud([dogChip('a', 'Nova'), dogChip('b', 'Juniper')]) });
    expect(m.host.querySelector('[data-testid^="dog-chip-"], [role="dialog"], dialog')).toBeNull();
    // The dogs' names are only in the focus-only row of Pet and Call buttons.
    const keys = m.host.querySelector('.nd-dog-keys');
    const outside = Array.from(m.host.querySelectorAll('.nd-hud > *')).filter((el) => el !== keys);
    for (const el of outside) expect(el.textContent).not.toContain('Nova');
    expect(byTestId(m.host, 'care-open').textContent).toBe(en.care.open);
    expect(m.host.querySelector('[data-testid="care-food"]')).toBeNull();
  });

  test('keyboard and switch players have Pet and Call for each dog, named for the dog, and nothing more', () => {
    const m = mount({ hud: readyHud([dogChip('a', 'Nova'), dogChip('third-pack', 'Basil')]) });
    const keys = Array.from(m.host.querySelectorAll<HTMLButtonElement>('.nd-dog-keys button'));
    expect(keys.map((b) => b.textContent)).toEqual([
      en.dogKeys.pet('Nova'), en.dogKeys.call('Nova'), en.dogKeys.pet('Basil'), en.dogKeys.call('Basil'),
    ]);
    expect(keys.map((b) => b.dataset.testid)).toEqual(['dog-pet-a', 'dog-call-a', 'dog-pet-third-pack', 'dog-call-third-pack']);
    expect(keys.every((b) => b.type === 'button')).toBe(true);
    expect(m.host.querySelector('.nd-dog-keys')?.getAttribute('aria-label')).toBe(en.hud.dogs);
  });

  test('each Pet button carries, for screen readers only, how the dog seems and what it would like', () => {
    const m = mount({ hud: readyHud([dogChip('a', 'Nova', { mood: 'sleepy', want: 'rest' }), dogChip('b', 'Juniper')]) });
    const about = (id: string): HTMLElement => {
      const pet = byTestId(m.host, `dog-pet-${id}`);
      const described = m.host.querySelector<HTMLElement>(`#${pet.getAttribute('aria-describedby') ?? 'none'}`);
      expect(described, `Pet ${id} is described`).not.toBeNull();
      return described as HTMLElement;
    };
    expect(about('a').textContent).toBe(`${en.dogKeys.seems('Nova', en.moods.sleepy)} ${en.wants.rest('Nova')}`);
    expect(about('b').textContent).toBe(`${en.dogKeys.seems('Juniper', en.moods.content)} ${en.dogKeys.settled('Juniper')}`);
    // Never on screen: the description is visually hidden, and Call and the buttons' own names stay plain.
    expect(about('a').classList.contains('nd-sr-only')).toBe(true);
    expect(byTestId(m.host, 'dog-pet-a').textContent).toBe(en.dogKeys.pet('Nova'));
    expect(byTestId(m.host, 'dog-call-a').hasAttribute('aria-describedby')).toBe(false);
    // It follows the dog: a new want reads at once.
    act(() => {
      m.hud.value = readyHud([dogChip('a', 'Nova', { mood: 'happy', want: 'play' }), dogChip('b', 'Juniper')]);
    });
    expect(about('a').textContent).toBe(`${en.dogKeys.seems('Nova', en.moods.happy)} ${en.wants.play('Nova')}`);
  });

  test('Pet strokes that dog and Call calls that dog over, and nothing opens', () => {
    const m = mount({ hud: readyHud([dogChip('a', 'Nova'), dogChip('b', 'Juniper')]) });
    click(byTestId(m.host, 'dog-pet-b'));
    expect(m.actions.pet).toHaveBeenCalledExactlyOnceWith('b');
    click(byTestId(m.host, 'dog-call-a'));
    expect(m.actions.call).toHaveBeenCalledExactlyOnceWith('a');
    expect(m.host.querySelector('[role="dialog"], dialog')).toBeNull();
  });

  test('a dog who is no longer home has no buttons', () => {
    const m = mount({ hud: readyHud([dogChip('a', 'Nova'), dogChip('b', 'Juniper')]) });
    act(() => {
      m.hud.value = readyHud([dogChip('b', 'Juniper')]);
    });
    expect(m.host.querySelector('[data-testid="dog-pet-a"], [data-testid="dog-call-a"]')).toBeNull();
    expect(byTestId(m.host, 'dog-pet-b')).toBeTruthy();
  });
});

describe('the Care button', () => {
  const openCare = (m: Mounted) => click(byTestId(m.host, 'care-open'));

  test('opens a drawer with the four labelled choices and focuses the first', () => {
    const m = mount();
    const care = byTestId(m.host, 'care-open');
    expect(care.getAttribute('aria-expanded')).toBe('false');
    openCare(m);
    expect(care.getAttribute('aria-expanded')).toBe('true');
    const drawer = m.host.querySelector(`#${care.getAttribute('aria-controls') ?? 'none'}`);
    expect(drawer?.getAttribute('aria-label')).toBe(en.care.group);
    expect(['food', 'water', 'toy', 'call'].map((id) => byTestId(m.host, `care-${id}`).textContent)).toEqual([
      en.care.food, en.care.water, en.care.toy, en.care.call,
    ]);
    expect(document.activeElement).toBe(byTestId(m.host, 'care-food'));
  });

  test('the dogs hear of it each time the drawer or its food picker opens, and at no other time', () => {
    const m = mount();
    expect(m.actions.careOpened).not.toHaveBeenCalled();
    openCare(m);
    expect(m.actions.careOpened).toHaveBeenCalledTimes(1);
    click(byTestId(m.host, 'care-food'));
    expect(m.actions.careOpened).toHaveBeenCalledTimes(2);
    click(byTestId(m.host, 'care-back'));
    click(byTestId(m.host, 'care-toy'));
    expect(m.actions.careOpened).toHaveBeenCalledTimes(2);
    openCare(m);
    expect(m.actions.careOpened).toHaveBeenCalledTimes(2);
    openCare(m);
    expect(m.actions.careOpened).toHaveBeenCalledTimes(3);
  });

  test('a second tap on Care puts the drawer away', () => {
    const m = mount();
    openCare(m);
    openCare(m);
    expect(m.host.querySelector('[data-testid="care-food"]')).toBeNull();
    expect(byTestId(m.host, 'care-open').getAttribute('aria-expanded')).toBe('false');
  });

  test('water serves at once and the drawer closes back to Care', () => {
    const m = mount();
    openCare(m);
    click(byTestId(m.host, 'care-water'));
    expect(m.actions.serveWater).toHaveBeenCalledOnce();
    expect(m.host.querySelector('[data-testid="care-water"]')).toBeNull();
    expect(document.activeElement).toBe(byTestId(m.host, 'care-open'));
  });

  test('call calls every dog at home', () => {
    const m = mount({ hud: readyHud([dogChip('a', 'Nova'), dogChip('b', 'Juniper'), dogChip('c', 'Basil')]) });
    openCare(m);
    click(byTestId(m.host, 'care-call'));
    expect(m.actions.call.mock.calls).toEqual([['a'], ['b'], ['c']]);
    expect(m.host.querySelector('[data-testid="care-call"]')).toBeNull();
  });

  test('food shows every food in place of the four buttons, one row with Back first; choosing one serves it and closes the drawer', () => {
    const m = mount();
    openCare(m);
    click(byTestId(m.host, 'care-food'));
    const picker = m.host.querySelector('#nd-food-picker');
    expect(picker?.getAttribute('role')).toBe('group');
    expect(m.host.querySelector(`#${picker?.getAttribute('aria-labelledby') ?? 'none'}`)?.textContent).toBe(en.care.chooseFood);
    // The drawer stays one row tall: the four buttons give way to the choices.
    for (const id of ['food', 'water', 'toy', 'call']) expect(m.host.querySelector(`[data-testid="care-${id}"]`)).toBeNull();
    const back = byTestId(m.host, 'care-back');
    expect(back.getAttribute('aria-label')).toBe(en.care.back);
    expect(picker?.firstElementChild?.nextElementSibling).toBe(back);
    const options = Array.from(m.host.querySelectorAll<HTMLButtonElement>('#nd-food-picker [data-choice]'));
    expect(options.map((o) => o.dataset.choice)).toEqual([...FOOD_IDS]);
    expect(options.map((o) => o.textContent)).toEqual(FOOD_IDS.map((id) => en.foods[id]));
    expect(document.activeElement).toBe(options[0]);
    click(options.find((o) => o.dataset.choice === 'salmon') as HTMLButtonElement);
    expect(m.actions.serveFood).toHaveBeenCalledExactlyOnceWith('salmon');
    expect(m.host.querySelector('#nd-food-picker')).toBeNull();
    expect(m.host.querySelector('[data-testid="care-food"]')).toBeNull();
    expect(document.activeElement).toBe(byTestId(m.host, 'care-open'));
  });

  test('toy opens a picker of every toy, each by name; choosing one tosses it', () => {
    const m = mount();
    openCare(m);
    click(byTestId(m.host, 'care-toy'));
    const options = Array.from(m.host.querySelectorAll<HTMLButtonElement>('#nd-toy-picker [data-choice]'));
    expect(options.map((o) => o.dataset.choice)).toEqual([...TOY_IDS]);
    expect(options.map((o) => o.textContent)).toEqual(TOY_IDS.map((id) => en.toys[id]));
    click(options.find((o) => o.dataset.choice === 'rope') as HTMLButtonElement);
    expect(m.actions.tossToy).toHaveBeenCalledExactlyOnceWith('rope');
  });

  test('Escape in a picker closes only the picker; Escape again puts the drawer away', () => {
    const m = mount();
    openCare(m);
    click(byTestId(m.host, 'care-food'));
    const escape = (el: Element | null) =>
      act(() => {
        el?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      });
    escape(m.host.querySelector('#nd-food-picker [data-choice]'));
    expect(m.host.querySelector('#nd-food-picker')).toBeNull();
    expect(document.activeElement).toBe(byTestId(m.host, 'care-food'));
    escape(byTestId(m.host, 'care-food'));
    expect(m.host.querySelector('[data-testid="care-food"]')).toBeNull();
    expect(document.activeElement).toBe(byTestId(m.host, 'care-open'));
    expect(m.actions.serveFood).not.toHaveBeenCalled();
  });

  test('Back returns to the four buttons, tossing nothing, with focus on Toy', () => {
    const m = mount();
    openCare(m);
    click(byTestId(m.host, 'care-toy'));
    click(byTestId(m.host, 'care-back'));
    expect(m.host.querySelector('#nd-toy-picker')).toBeNull();
    expect(document.activeElement).toBe(byTestId(m.host, 'care-toy'));
    expect(m.actions.tossToy).not.toHaveBeenCalled();
  });

  test('a drawer always opens on its four buttons, never on a picker left open', () => {
    const m = mount();
    openCare(m);
    click(byTestId(m.host, 'care-food'));
    openCare(m);
    openCare(m);
    expect(m.host.querySelector('#nd-food-picker')).toBeNull();
  });

  test('touching the scene puts the drawer away', () => {
    const m = mount();
    openCare(m);
    touchStage();
    expect(m.host.querySelector('[data-testid="care-food"]')).toBeNull();
  });
});

describe('captions', () => {
  test('a caption shows on the caption line and is read once by the live region', async () => {
    const m = mount();
    const line = 'Nova comes over to say hello.';
    const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    act(() => {
      m.hud.value = { ...m.hud.value, caption: line };
    });
    expect(m.host.querySelector('.nd-caption')?.textContent).toBe(line);
    expect(m.host.querySelector('.nd-caption')?.getAttribute('aria-hidden')).toBe('true');
    const echo = m.host.querySelector<HTMLElement>('.nd-caption span')!;
    await Promise.resolve();
    expect(m.host.querySelector('.nd-sr-only[role="status"]')?.textContent).toBe(line);
    expect(echo.style.visibility).toBe('hidden');
    await frame();
    expect(echo.style.visibility).toBe('hidden');
    await frame();
    expect(echo.style.visibility).toBe('');
  });
});

describe('storage during play', () => {
  const text = en.settings.progress;

  test('opening only needs a reminder once there are changes waiting', () => {
    const m = mount({ saveStorage: { status: 'opening' } });
    expect(m.host.querySelector('.nd-update')).toBeNull();
    act(() => { m.saveStorage.hasUnsavedChanges.value = true; });
    expect(byTestId(m.host, 'storage-notice').textContent).toContain(text.bannerOpening);
    expect(m.host.querySelector('[data-testid="storage-retry"]')).toBeNull();
    expect(byTestId(m.host, 'storage-save-copy')).toBeTruthy();
    click(byTestId(m.host, 'storage-dismiss'));
    expect(m.host.querySelector('.nd-update')).toBeNull();
    act(() => {
      m.saveStorage.status.value = 'unavailable';
      m.saveStorage.unavailableReason.value = 'unavailable';
    });
    expect(byTestId(m.host, 'storage-notice').textContent).toContain(text.bannerUnavailable);
  });

  test('a long write offers a copy without calling storage unavailable, then clears', () => {
    const m = mount({ saveStorage: { status: 'saving', hasUnsavedChanges: true } });
    m.advance(1999);
    expect(m.host.querySelector('.nd-update')).toBeNull();
    m.advance(1);
    expect(byTestId(m.host, 'storage-notice').textContent).toContain(text.bannerUnsaved);
    expect(m.host.querySelector('[data-testid="storage-retry"]')).toBeNull();
    act(() => {
      m.saveStorage.hasUnsavedChanges.value = false;
      m.saveStorage.status.value = 'saved';
    });
    expect(m.host.querySelector('.nd-update')).toBeNull();
  });

  test('a pending write can be retried once, then a later interruption can speak again', async () => {
    const m = mount({ saveStorage: { status: 'unsaved', hasUnsavedChanges: true, writeFailed: true } });
    let finish!: (ok: boolean) => void;
    m.saveStorage.retryStorage.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    const retry = byTestId(m.host, 'storage-retry');
    retry.focus();
    click(retry);
    expect(document.activeElement).toBe(retry);
    expect(retry.getAttribute('aria-disabled')).toBe('true');
    click(retry);
    click(byTestId(m.host, 'storage-save-copy'));
    expect(m.saveStorage.retryStorage).toHaveBeenCalledOnce();
    expect(m.actions.exportSave).not.toHaveBeenCalled();
    await settle(() => {
      m.saveStorage.status.value = 'saved';
      m.saveStorage.writeFailed.value = false;
      m.saveStorage.hasUnsavedChanges.value = false;
      finish(true);
    });
    expect(m.host.querySelector('.nd-update')).toBeNull();
    act(() => {
      m.saveStorage.status.value = 'unsaved';
      m.saveStorage.hasUnsavedChanges.value = true;
      m.saveStorage.writeFailed.value = true;
    });
    expect(byTestId(m.host, 'storage-notice').textContent).toContain(text.bannerUnsaved);
  });

  test('a newer version keeps copying available without offering to overwrite its save', async () => {
    const m = mount({ ios: true, saveStorage: { status: 'unavailable', unavailableReason: 'newer' } });
    const notice = byTestId(m.host, 'storage-notice');
    expect(notice.textContent).toContain(text.bannerNewer);
    expect(m.host.querySelector('[data-testid="storage-retry"]')).toBeNull();
    m.saveFile.mockResolvedValueOnce('cancelled');
    await settle(() => byTestId(m.host, 'storage-save-copy').click());
    expect(m.saveFile.mock.calls[0]?.[2]).toEqual({ share: true });
    expect(notice.textContent).toContain(text.bannerNewer);
    await settle(() => byTestId(m.host, 'storage-save-copy').click());
    expect(notice.textContent).toContain(text.bannerSavedHere);
    expect(m.host.querySelector('.nd-sr-only[role="status"]')?.textContent).toContain(text.savedHere);
    m.advance(3500);
    expect(notice.textContent).toContain(text.bannerNewer);
  });
});

describe('update ready', () => {
  test('a gentle bar appears, Refresh applies the update and Later hides it', async () => {
    const m = mount();
    expect(m.host.querySelector('[data-testid="apply-update"]')).toBeNull();
    act(() => {
      m.pwa.updateReady.value = true;
    });
    expect(m.host.textContent).toContain(en.update.ready);
    await settle(() => byTestId(m.host, 'apply-update').click());
    expect(m.pwa.applyUpdate).toHaveBeenCalledOnce();
    const later = Array.from(m.host.querySelectorAll('button')).find((b) => b.textContent === en.update.later);
    click(later as HTMLButtonElement);
    expect(m.host.querySelector('[data-testid="apply-update"]')).toBeNull();
  });

  test('a blocked refresh offers a copy and later rechecks storage even after copying', async () => {
    const m = mount({ saveStorage: { status: 'saving', hasUnsavedChanges: true } });
    act(() => { m.pwa.updateReady.value = true; });
    m.pwa.applyUpdate.mockResolvedValue({ status: 'blocked', reason: 'timeout' });
    await settle(() => byTestId(m.host, 'apply-update').click());
    const notice = byTestId(m.host, 'update-notice');
    expect(notice.textContent).toContain(en.update.blockedWait);
    m.actions.exportSave.mockRejectedValueOnce(new Error('Storage paused'));
    await settle(() => byTestId(m.host, 'update-save-copy').click());
    expect(notice.textContent).toContain(en.settings.progress.saveTrouble);
    await settle(() => byTestId(m.host, 'update-save-copy').click());
    expect(notice.textContent).toContain(en.settings.progress.saved);
    expect(m.pwa.applyUpdate).toHaveBeenCalledOnce();
    await settle(() => byTestId(m.host, 'apply-update').click());
    expect(m.pwa.applyUpdate.mock.calls).toEqual([[], []]);
    expect(notice.textContent).toContain(en.update.blockedWait);
    act(() => {
      m.saveStorage.hasUnsavedChanges.value = false;
      m.saveStorage.status.value = 'saved';
    });
    expect(notice.textContent).toContain(en.update.ready);
  });

  test('a pending save in an earlier profile keeps Refresh here without offering another player’s file', async () => {
    const m = mount();
    act(() => { m.pwa.updateReady.value = true; });
    m.pwa.applyUpdate.mockResolvedValueOnce({ status: 'blocked', reason: 'other-profile' });
    await settle(() => byTestId(m.host, 'apply-update').click());
    expect(byTestId(m.host, 'update-notice').textContent).toContain(en.update.blockedOther);
    expect(m.host.querySelector('[data-testid="update-save-copy"]')).toBeNull();
    await settle(() => byTestId(m.host, 'apply-update').click());
    expect(m.pwa.applyUpdate).toHaveBeenCalledTimes(2);
    expect(m.saveFile).not.toHaveBeenCalled();
  });

  test('a separate guest visit offers a file in the banner and Settings without retrying into the new visit', async () => {
    const m = mount({ saveStorage: { status: 'unavailable', unavailableReason: 'separate', hasUnsavedChanges: true } });
    expect(byTestId(m.host, 'storage-notice').textContent).toContain(en.settings.progress.bannerSeparate);
    expect(m.host.querySelector('[data-testid="storage-retry"]')).toBeNull();
    click(byTestId(m.host, 'open-settings'));
    expect(byTestId(m.host, 'storage-status').textContent).toBe(en.settings.progress.storageSeparate);
    expect(m.host.querySelector('[data-testid="retry-storage"]')).toBeNull();
    click(m.host.querySelector<HTMLElement>(`[aria-label="${en.settings.close}"]`)!);
    act(() => { m.pwa.updateReady.value = true; });
    expect(byTestId(m.host, 'update-notice').textContent).toContain(en.update.blockedSeparate);
    expect(m.host.querySelector('[data-testid="apply-update"]')).toBeNull();
    await settle(() => byTestId(m.host, 'update-save-copy').click());
    expect(m.saveFile).toHaveBeenCalledOnce();
    expect(m.pwa.applyUpdate).not.toHaveBeenCalled();
    click(byTestId(m.host, 'update-dismiss'));
    expect(byTestId(m.host, 'storage-notice').textContent).toContain(en.settings.progress.bannerSeparate);
  });

  test('an update and refused storage share one banner, then Later returns to storage help', async () => {
    const m = mount({ saveStorage: { status: 'unavailable', unavailableReason: 'unavailable', hasUnsavedChanges: true } });
    act(() => { m.pwa.updateReady.value = true; });
    expect(m.host.querySelectorAll('.nd-update')).toHaveLength(1);
    expect(byTestId(m.host, 'update-notice').textContent).toContain(en.update.blockedUnavailable);
    m.saveStorage.retryStorage.mockResolvedValueOnce(false);
    m.pwa.applyUpdate.mockResolvedValueOnce({ status: 'blocked', reason: 'unavailable' });
    await settle(() => byTestId(m.host, 'apply-update').click());
    expect(m.saveStorage.retryStorage).toHaveBeenCalledBefore(m.pwa.applyUpdate);
    click(byTestId(m.host, 'update-dismiss'));
    expect(m.host.querySelectorAll('.nd-update')).toHaveLength(1);
    expect(byTestId(m.host, 'storage-notice').textContent).toContain(en.settings.progress.bannerUnavailable);
    click(byTestId(m.host, 'storage-dismiss'));
    expect(m.host.querySelector('.nd-update')).toBeNull();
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

  test('they teach the controls in order, one at a time, and doing each one hides its hint', () => {
    const m = mount();
    expect(hint(m)).toBeNull();
    m.advance(HINT_FIRST_MS);
    expect(hint(m)).toBe(en.hints.pet);
    touchStage();
    expect(hint(m)).toBeNull();
    m.advance(HINT_GAP_MS);
    expect(hint(m)).toBe(en.hints.care);
    click(byTestId(m.host, 'care-open'));
    expect(hint(m)).toBeNull();
    expect(JSON.parse(m.storage.getItem(HINTS_KEY) ?? '[]')).toEqual(['pet', 'care']);
  });

  test('the hints match the controls there are, and none speaks of opening anything about a dog', () => {
    expect(Object.keys(en.hints)).toEqual(['pet', 'care']);
    expect(en.hints.pet).toMatch(/^Stroke a dog/);
    expect(en.hints.care).toContain(en.care.open);
  });

  test('petting from the focus-only Pet button also counts as petting', () => {
    const m = mount();
    m.advance(HINT_FIRST_MS);
    expect(hint(m)).toBe(en.hints.pet);
    click(byTestId(m.host, 'dog-pet-a'));
    expect(hint(m)).toBeNull();
    m.advance(HINT_GAP_MS);
    expect(hint(m)).toBe(en.hints.care);
  });

  test('a device that saw the earlier hints sees only the ones still to come', () => {
    const storage = new MemoryStorage();
    storage.setItem(HINTS_KEY, JSON.stringify(['pet', 'card']));
    const m = mount({ storage });
    m.advance(HINT_FIRST_MS);
    expect(hint(m)).toBe(en.hints.care);
  });

  test.each([false, true])('a toy drag makes room before a hint or Home Screen card appears, iOS %s', ios => {
    const storage = new MemoryStorage();
    if (ios) storage.setItem(HINTS_KEY, JSON.stringify(['pet', 'care']));
    const m = mount({ storage, ios });
    const aiming = (active: boolean) => act(() => {
      m.hud.value = { ...m.hud.value, tossViewActive: active, features: { 'play.dragToss': 'drag' } };
    });
    touchStage();
    aiming(true);
    m.advance(30_000);
    expect(hint(m)).toBeNull();
    expect(m.host.querySelector('.nd-card')).toBeNull();
    aiming(false);
    m.advance(Math.max(HINT_FIRST_MS, HINT_GAP_MS));
    if (ios) expect(m.host.querySelector('.nd-card')?.textContent).toContain(en.installHelp.add);
    else expect(hint(m)).toBe(en.hints.care);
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
    storage.setItem(HINTS_KEY, JSON.stringify(['pet', 'care']));
    const m = mount({ storage });
    m.advance(60_000);
    expect(hint(m)).toBeNull();
  });

  test('iPhone Safari gets the Home Screen card once, after the hints', () => {
    const storage = new MemoryStorage();
    storage.setItem(HINTS_KEY, JSON.stringify(['pet', 'care']));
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
