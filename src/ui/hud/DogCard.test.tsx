// @vitest-environment happy-dom
import { act } from 'preact/test-utils';
import { afterEach, describe, expect, test } from 'vitest';
import { MOOD_IDS, type OutfitDef } from '../../dogs/types';
import { WANT_IDS } from '../../game/ids';
import { en } from '../../strings/en';
import { byTestId, click, dogChip, mountApp, readyHud } from '../test-harness';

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

const card = (m: Mounted): HTMLElement | null => m.host.querySelector('[data-testid="dog-card"]');
const shown = (m: Mounted): HTMLElement => {
  const el = card(m);
  if (!el) throw new Error('No dog card is open');
  return el;
};
const line = (m: Mounted, which: 'mood' | 'want') => byTestId(shown(m), `dog-card-${which}`).textContent;
const escape = (el: Element) =>
  act(() => {
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  });

describe('a tap on a dog', () => {
  test('opens a small card about that dog: name, how the dog seems, what the dog would like', () => {
    const m = mount({ hud: readyHud([dogChip('a', 'Nova', { mood: 'curious', want: 'play' }), dogChip('b', 'Juniper')]) });
    expect(card(m)).toBeNull();
    m.tapDog('a');
    const el = shown(m);
    expect(el.dataset.dog).toBe('a');
    expect(el.getAttribute('role')).toBe('dialog');
    expect(el.getAttribute('aria-modal')).toBeNull();
    expect(el.tagName).not.toBe('DIALOG');
    const title = el.querySelector(`#${CSS.escape(el.getAttribute('aria-labelledby') ?? '')}`);
    expect(title?.textContent).toBe('Nova');
    expect(line(m, 'mood')).toBe('Nova seems curious.');
    expect(line(m, 'want')).toBe('Nova is ready to play.');
    const description = el.querySelector(`#${CSS.escape(el.getAttribute('aria-describedby') ?? '')}`);
    expect(description?.textContent).toBe('Nova seems curious.Nova is ready to play.');
  });

  test('a dog who would like nothing in particular is all set', () => {
    const m = mount({ hud: readyHud([dogChip('a', 'Nova', { want: null })]) });
    m.tapDog('a');
    expect(line(m, 'want')).toBe(en.dogCard.settled('Nova'));
  });

  test('every mood and every want reads as a warm sentence, with no meter or number', () => {
    for (const mood of MOOD_IDS) {
      for (const want of [null, ...WANT_IDS]) {
        const m = mount({ hud: readyHud([dogChip('a', 'Nova', { mood, want, attentive: 1 })]) });
        m.tapDog('a');
        expect(line(m, 'mood')).toBe(`Nova seems ${en.moods[mood]}.`);
        expect(line(m, 'want')).toBe(want ? en.wants[want]('Nova') : en.dogCard.settled('Nova'));
        expect(shown(m).textContent).not.toMatch(/\d/);
        expect(shown(m).querySelector('[role="progressbar"], meter, progress')).toBeNull();
        m.unmount();
        app = null;
      }
    }
  });

  test('the card follows the dog as the HudModel changes', () => {
    const m = mount({ hud: readyHud([dogChip('a', 'Nova', { want: 'snack' })]) });
    m.tapDog('a');
    expect(line(m, 'want')).toBe(en.wants.snack('Nova'));
    act(() => {
      m.hud.value = readyHud([dogChip('a', 'Nova', { want: null, mood: 'sleepy' })]);
    });
    expect(line(m, 'want')).toBe(en.dogCard.settled('Nova'));
    expect(line(m, 'mood')).toBe('Nova seems sleepy.');
  });

  test('a tap on another dog shows that dog instead', () => {
    const m = mount();
    m.tapDog('a');
    m.tapDog('b');
    expect(m.host.querySelectorAll('[data-testid="dog-card"]')).toHaveLength(1);
    expect(shown(m).dataset.dog).toBe('b');
    expect(line(m, 'mood')).toContain('Juniper');
  });

  test('a tap on the floor or a prop puts the card away; the next tap on a dog opens it again', () => {
    const m = mount();
    m.tapDog('a');
    // Used up putting the card away: the shell keeps that tap from the dogs.
    expect(m.tapFloor()).toBe(true);
    expect(card(m)).toBeNull();
    m.tapDog('b');
    expect(shown(m).dataset.dog).toBe('b');
    expect(m.tapFloor()).toBe(true);
    // With no card open, a tap on the floor changes nothing and goes to the dogs as the player
    // pointing somewhere; an open Care drawer is left to its own rules.
    expect(m.tapFloor()).toBe(false);
    expect(m.tapFloor()).toBe(false);
    expect(card(m)).toBeNull();
  });

  test('a tap on a dog who is not home changes nothing', () => {
    const m = mount({ hud: readyHud([dogChip('a', 'Nova')]) });
    m.tapDog('not-home');
    expect(card(m)).toBeNull();
  });

  test('the card stays open while the scene is touched, so a dog can be stroked beside it', () => {
    const m = mount();
    m.tapDog('a');
    const stage = document.createElement('canvas');
    document.body.append(stage);
    act(() => {
      stage.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    });
    stage.remove();
    expect(shown(m).dataset.dog).toBe('a');
  });
});

describe('inside the card', () => {
  test('focus lands on Pet; Pet strokes that dog and Call calls that dog over', () => {
    const m = mount();
    m.tapDog('b');
    const pet = byTestId(shown(m), 'dog-card-pet');
    expect(document.activeElement).toBe(pet);
    expect(pet.textContent).toBe(en.dogCard.pet);
    click(pet);
    expect(m.actions.pet).toHaveBeenCalledExactlyOnceWith('b');
    const call = byTestId(shown(m), 'dog-card-call');
    expect(call.textContent).toBe(en.dogCard.call);
    click(call);
    expect(m.actions.call).toHaveBeenCalledExactlyOnceWith('b');
    expect(card(m)).not.toBeNull();
  });

  test('the close button and Escape put the card away', () => {
    const m = mount();
    m.tapDog('a');
    const close = byTestId(shown(m), 'dog-card-close');
    expect(close.getAttribute('aria-label')).toBe(en.dogCard.close);
    click(close);
    expect(card(m)).toBeNull();
    m.tapDog('a');
    escape(byTestId(shown(m), 'dog-card-pet'));
    expect(card(m)).toBeNull();
  });

  test('Escape puts the card away even when focus has left it', () => {
    const m = mount();
    m.tapDog('a');
    (document.activeElement as HTMLElement | null)?.blur();
    escape(document.body);
    expect(card(m)).toBeNull();
  });

  test('shows the dog\'s mark on its plate when the pack has one, and nothing when it has none', () => {
    const m = mount({ hud: readyHud([dogChip('a', 'Nova', { mark: '/dogs/a/mark.png' }), dogChip('b', 'Juniper')]) });
    m.tapDog('a');
    const plate = shown(m).querySelector('.nd-mark');
    expect(plate?.getAttribute('aria-hidden')).toBe('true');
    expect(plate?.getAttribute('data-size')).toBe('large');
    const img = plate?.querySelector('img');
    expect(img?.getAttribute('src')).toBe('/dogs/a/mark.png');
    expect(img?.getAttribute('alt')).toBe('');
    m.tapDog('b');
    expect(shown(m).querySelector('.nd-mark, img')).toBeNull();
  });

  test('a mark that cannot be shown leaves no empty frame behind', () => {
    const m = mount({ hud: readyHud([dogChip('a', 'Nova', { mark: '/dogs/a/not-there.png' })]) });
    m.tapDog('a');
    act(() => {
      shown(m).querySelector('img')?.dispatchEvent(new Event('error'));
    });
    expect(shown(m).querySelector('.nd-mark, img')).toBeNull();
    expect(shown(m).textContent).toContain('Nova');
  });

  test('offers the outfit choice only when the pack has outfits', () => {
    const outfits: OutfitDef[] = [
      { id: 'everyday', labelKey: 'outfit.everyday', render: {} },
      { id: 'christmas', labelKey: 'outfit.christmas', months: [12], render: {} },
    ];
    const m = mount({ hud: readyHud([dogChip('a', 'Nova'), dogChip('b', 'Juniper', { outfits, outfit: 'seasonal' })]) });
    m.tapDog('a');
    expect(shown(m).querySelector('fieldset')).toBeNull();
    m.tapDog('b');
    // Folded to one line naming what the dog wears now, so the card stays small over the scene.
    const fold = shown(m).querySelector<HTMLDetailsElement>('[data-testid="dog-card-outfit"]');
    expect(fold?.open).toBe(false);
    expect(fold?.querySelector('summary')?.textContent).toBe(en.dogCard.outfitNow('Follow the seasons'));
    const group = shown(m).querySelector('fieldset');
    expect(group?.querySelector('legend')?.textContent).toBe(en.dogCard.outfit);
    const options = Array.from(group?.querySelectorAll('label') ?? []);
    expect(options.map((l) => l.textContent)).toEqual(['Follow the seasons', 'No outfit', 'Everyday', 'Christmas']);
    expect(options[0]?.querySelector('input')?.checked).toBe(true);
    click(options[3]?.querySelector('input') as HTMLInputElement);
    expect(m.actions.setOutfit).toHaveBeenCalledExactlyOnceWith('b', 'christmas');
  });

  test('unfolded, the outfit choice takes the place of the two lines and Pet and Call, so the card stays short', () => {
    const outfits: OutfitDef[] = [{ id: 'everyday', labelKey: 'outfit.everyday', render: {} }];
    const m = mount({ hud: readyHud([dogChip('a', 'Nova'), dogChip('b', 'Juniper', { outfits })]) });
    m.tapDog('b');
    const lines = () => shown(m).querySelector<HTMLElement>('.nd-dog-card-lines')!;
    const actions = () => shown(m).querySelector<HTMLElement>('.nd-actions')!;
    const fold = () => shown(m).querySelector<HTMLDetailsElement>('[data-testid="dog-card-outfit"]')!;
    const toggle = (open: boolean) => act(() => {
      fold().open = open;
      fold().dispatchEvent(new Event('toggle'));
    });
    expect(lines().hidden).toBe(false);
    expect(actions().hidden).toBe(false);
    toggle(true);
    expect(lines().hidden).toBe(true);
    expect(actions().hidden).toBe(true);
    toggle(false);
    expect(lines().hidden).toBe(false);
    expect(actions().hidden).toBe(false);
    // Folded again for the next dog shown.
    toggle(true);
    m.tapDog('a');
    expect(lines().hidden).toBe(false);
  });
});

describe('the card and the rest of the home', () => {
  test('keyboard and switch users open a card from the focus-only buttons, and focus returns there', () => {
    const m = mount();
    const open = byTestId(m.host, 'dog-open-b');
    act(() => open.focus());
    click(open);
    expect(shown(m).dataset.dog).toBe('b');
    expect(document.activeElement).toBe(byTestId(shown(m), 'dog-card-pet'));
    escape(byTestId(shown(m), 'dog-card-pet'));
    expect(card(m)).toBeNull();
    expect(document.activeElement).toBe(byTestId(m.host, 'dog-open-b'));
  });

  test('one panel at a time: Care puts the card away, and a tap on a dog puts Care away', () => {
    const m = mount();
    m.tapDog('a');
    click(byTestId(m.host, 'care-open'));
    expect(card(m)).toBeNull();
    expect(m.host.querySelector('[data-testid="care-food"]')).not.toBeNull();
    m.tapDog('a');
    expect(shown(m).dataset.dog).toBe('a');
    expect(m.host.querySelector('[data-testid="care-food"]')).toBeNull();
    expect(byTestId(m.host, 'care-open').getAttribute('aria-expanded')).toBe('false');
  });

  test('a dog who is no longer home has no card', () => {
    const m = mount();
    m.tapDog('b');
    act(() => {
      m.hud.value = readyHud([dogChip('a', 'Nova')]);
    });
    expect(card(m)).toBeNull();
  });

  test('the home watches for taps on dogs only while it is showing', () => {
    const m = mount();
    expect(m.watching()).toBe(1);
    act(() => {
      m.hud.value = { ...m.hud.value, phase: 'retry' };
    });
    expect(m.watching()).toBe(0);
    m.tapDog('a');
    expect(card(m)).toBeNull();
  });
});

describe('Escape with the settings sheet open over a card', () => {
  /**
   * Escape as a browser treats it: the keydown runs first, and only if nothing cancelled it does
   * the topmost open <dialog> get its close request (a `cancel` event). happy-dom does not send
   * that request itself, so this plays the browser's part. Returns whether the keydown was let through.
   */
  const pressEscape = (el: Element): boolean => {
    let through = false;
    act(() => {
      const key = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
      el.dispatchEvent(key);
      through = !key.defaultPrevented;
      const dialogs = document.querySelectorAll<HTMLDialogElement>('dialog[open]');
      const top = dialogs[dialogs.length - 1];
      if (through && top) top.dispatchEvent(new Event('cancel', { cancelable: true }));
    });
    return through;
  };
  const settings = (m: Mounted) => m.host.querySelector<HTMLDialogElement>('dialog.nd-sheet');

  test('Escape reaches the settings sheet and closes it, leaving the card in place', () => {
    const m = mount();
    m.tapDog('a');
    click(byTestId(m.host, 'open-settings'));
    const sheet = settings(m);
    expect(sheet?.open).toBe(true);
    const inside = sheet?.querySelector('button') as HTMLButtonElement;
    act(() => inside.focus());
    expect(pressEscape(inside)).toBe(true);
    expect(settings(m)).toBeNull();
    expect(shown(m).dataset.dog).toBe('a');
    // With the sheet gone, the card is on top, and the next Escape puts it away.
    expect(pressEscape(document.activeElement ?? document.body)).toBe(true);
    expect(card(m)).toBeNull();
  });

  test('with focus outside the sheet, Escape still goes to the sheet and not to the card', () => {
    const m = mount();
    m.tapDog('a');
    click(byTestId(m.host, 'open-settings'));
    (document.activeElement as HTMLElement | null)?.blur();
    expect(pressEscape(document.body)).toBe(true);
    expect(settings(m)).toBeNull();
    expect(shown(m).dataset.dog).toBe('a');
  });

  test('while the rotate note covers the home, Escape leaves the card in place', () => {
    const m = mount();
    m.tapDog('a');
    act(() => m.media.set(true));
    expect((byTestId(m.host, 'rotate-overlay') as HTMLDialogElement).open).toBe(true);
    expect(pressEscape(document.body)).toBe(true);
    expect(byTestId(m.host, 'rotate-overlay')).not.toBeNull();
    act(() => m.media.set(false));
    expect(shown(m).dataset.dog).toBe('a');
  });

  test('Escape on the card is let through for the rest of the page', () => {
    const m = mount();
    m.tapDog('a');
    expect(pressEscape(byTestId(shown(m), 'dog-card-pet'))).toBe(true);
    expect(card(m)).toBeNull();
  });
});
