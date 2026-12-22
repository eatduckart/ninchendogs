// @vitest-environment happy-dom
import { act } from 'preact/test-utils';
import { afterEach, describe, expect, test } from 'vitest';
import { TOY_IDS } from '../../game/ids';
import { en } from '../../strings/en';
import { lintText } from '../../strings/lint';
import { byTestId, click, dogChip, mountApp, readyHud } from '../test-harness';
import { toyOptions } from './Care';

type Mounted = ReturnType<typeof mountApp>;
let app: Mounted | null = null;

afterEach(() => {
  app?.unmount();
  app = null;
});

function openToyPicker(hud = readyHud([dogChip('a', 'Nova', { holding: 'ball' }), dogChip('b', 'Juniper')])): Mounted {
  app = mountApp({ hud });
  click(byTestId(app.host, 'care-open'));
  click(byTestId(app.host, 'care-toy'));
  return app;
}

describe('a quick choice as Care opens', () => {
  for (const picker of ['food', 'toy']) {
    test(`keeps ${picker} open when tapped before the next paint`, async () => {
      const m = mountApp();
      app = m;
      // Let the drawer render without flushing its after-paint effects yet.
      byTestId(m.host, 'care-open').click();
      await Promise.resolve();
      click(byTestId(m.host, `care-${picker}`));
      const first = m.host.querySelector(`#nd-${picker}-picker [data-choice]`);
      expect(first).not.toBeNull();
      expect(document.activeElement).toBe(first);
      expect(m.actions.careOpened).toHaveBeenCalledTimes(picker === 'food' ? 2 : 1);
      expect(m.actions.tossToy).not.toHaveBeenCalled();
      expect(m.actions.serveFood).not.toHaveBeenCalled();
    });
  }
});

describe('Escape from the Care button', () => {
  for (const picker of ['food', 'toy']) {
    test(`steps back from ${picker} first and then closes the drawer`, () => {
      const m = mountApp();
      app = m;
      const care = byTestId(m.host, 'care-open');
      click(care);
      click(byTestId(m.host, `care-${picker}`));
      // Tab past the choices to the Care button itself.
      care.focus();
      const escape = () => act(() => {
        document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      });
      expect(m.host.querySelector('.nd-picker')).not.toBeNull();
      escape();
      expect(m.host.querySelector('.nd-picker')).toBeNull();
      expect(care.getAttribute('aria-expanded')).toBe('true');
      expect(document.activeElement).toBe(byTestId(m.host, `care-${picker}`));
      escape();
      expect(care.getAttribute('aria-expanded')).toBe('false');
      expect(document.activeElement).toBe(care);
      expect(m.actions.serveFood).not.toHaveBeenCalled();
      expect(m.actions.tossToy).not.toHaveBeenCalled();
    });
  }
});

describe('Escape straight after a picker opens', () => {
  for (const picker of ['food', 'toy']) {
    test(`brings the four buttons back from ${picker}, before the next paint`, async () => {
      const m = mountApp();
      app = m;
      click(byTestId(m.host, 'care-open'));
      const opener = () => byTestId(m.host, `care-${picker}`);
      opener().focus();
      // Let each change render without flushing its after-paint effects yet.
      opener().click();
      await Promise.resolve();
      expect(document.activeElement).toBe(m.host.querySelector(`#nd-${picker}-picker [data-choice]`));
      document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await Promise.resolve();
      expect(m.host.querySelector('.nd-picker')).toBeNull();
      expect(document.activeElement).toBe(opener());
      expect(byTestId(m.host, 'care-open').getAttribute('aria-expanded')).toBe('true');
    });
  }
});

describe('toy choices', () => {
  test('a toy a dog is holding shows as with that dog; the rest are offered as usual', () => {
    const options = toyOptions([dogChip('a', 'Nova', { holding: 'rope' }), dogChip('b', 'Juniper')]);
    expect(options.map((o) => o.id)).toEqual([...TOY_IDS]);
    expect(options.find((o) => o.id === 'rope')?.unavailable).toBe(en.care.toyWith('Nova'));
    expect(options.filter((o) => o.id !== 'rope').every((o) => o.unavailable === undefined)).toBe(true);
  });

  test('with nothing held, every toy is offered', () => {
    expect(toyOptions([dogChip('a', 'Nova'), dogChip('b', 'Juniper', { holding: null })]).every((o) => o.unavailable === undefined)).toBe(true);
  });

  test('the reason reads gently', () => {
    expect(lintText(en.care.toyPending)).toEqual([]);
    expect(lintText(en.care.toyWith('Nova'))).toEqual([]);
  });
});

describe('the Toy picker', () => {
  test('allows for each possible note while reading only the current one', () => {
    const m = openToyPicker();
    const ball = byTestId(m.host, 'toy-ball');
    const notes = () => Array.from(ball.querySelectorAll('[aria-hidden="true"][data-note]'), (node) =>
      node.getAttribute('data-note'));
    expect(notes()).toEqual([en.care.toyPending, ...m.hud.value.dogs.map((dog) => en.care.toyWith(dog.name))]);
    expect(ball.textContent).toBe(en.toys.ball + ' ' + en.care.toyWith(m.hud.value.dogs[0].name));
    const updated = [dogChip('a', 'Nova'), dogChip('c', 'Olive')];
    act(() => { m.hud.value = readyHud(updated, { pendingToys: ['ball'] }); });
    expect(notes()).toEqual([en.care.toyPending, ...updated.map((dog) => en.care.toyWith(dog.name))]);
    expect(ball.textContent).toBe(en.toys.ball + ' ' + en.care.toyPending);
  });

  test('a pending choice stays in focus and names the holder on pickup', () => {
    const m = openToyPicker();
    const pickedUp = m.hud.value;
    const dogs = pickedUp.dogs.map((dog) => ({ ...dog, holding: null }));
    act(() => { m.hud.value = readyHud(dogs, { pendingToys: ['ball', 'rope'] }); });
    const ball = byTestId(m.host, 'toy-ball');
    const note = () => ball.querySelector('.nd-picker-note')?.textContent;
    expect(ball.getAttribute('aria-disabled')).toBe('true');
    expect(note()).toBe('On its way');
    expect(byTestId(m.host, 'toy-rope').getAttribute('aria-disabled')).toBe('true');
    expect(byTestId(m.host, 'toy-macaron').hasAttribute('aria-disabled')).toBe(false);
    click(ball);
    expect(m.actions.tossToy).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(ball);

    act(() => { m.hud.value = { ...pickedUp, pendingToys: ['ball'] }; });
    expect(note()).toBe(en.care.toyWith(pickedUp.dogs[0].name));
    expect(ball.getAttribute('aria-disabled')).toBe('true');
    expect(document.activeElement).toBe(ball);
    click(byTestId(m.host, 'toy-rope'));
    expect(m.actions.tossToy).toHaveBeenCalledExactlyOnceWith('rope');
  });

  test('marks a held toy unavailable, in words under its name, and keeps it in place', () => {
    const m = openToyPicker();
    const ball = byTestId(m.host, 'toy-ball');
    expect(ball.getAttribute('aria-disabled')).toBe('true');
    expect(ball.textContent).toContain(en.toys.ball);
    expect(ball.querySelector('.nd-picker-note')?.textContent).toBe(en.care.toyWith('Nova'));
    expect(byTestId(m.host, 'toy-rope').hasAttribute('aria-disabled')).toBe(false);
    // Still the first choice, so focus lands on it as usual.
    expect(document.activeElement).toBe(ball);
  });

  test('choosing a held toy tosses nothing and leaves the picker open', () => {
    const m = openToyPicker();
    click(byTestId(m.host, 'toy-ball'));
    expect(m.actions.tossToy).not.toHaveBeenCalled();
    expect(m.host.querySelector('#nd-toy-picker')).not.toBeNull();
    click(byTestId(m.host, 'toy-rope'));
    expect(m.actions.tossToy).toHaveBeenCalledExactlyOnceWith('rope');
  });

  test('a toy set down while the picker is open can be tossed again', () => {
    const m = openToyPicker();
    act(() => {
      m.hud.value = readyHud([dogChip('a', 'Nova'), dogChip('b', 'Juniper')]);
    });
    const ball = byTestId(m.host, 'toy-ball');
    expect(ball.hasAttribute('aria-disabled')).toBe(false);
    expect(ball.textContent).toBe(en.toys.ball);
    click(ball);
    expect(m.actions.tossToy).toHaveBeenCalledExactlyOnceWith('ball');
  });
});

describe('the view while a toy is chosen (gate G2 home.tossView)', () => {
  test('tells the shell while the toy picker is open, and only that picker', () => {
    const m = openToyPicker(readyHud([dogChip('a', 'Nova'), dogChip('b', 'Juniper')]));
    expect(m.actions.choosingToy.mock.calls).toEqual([[true]]);
    click(byTestId(m.host, 'care-back'));
    expect(m.actions.choosingToy.mock.calls).toEqual([[true], [false]]);
    click(byTestId(m.host, 'care-food'));
    expect(m.actions.choosingToy).toHaveBeenCalledTimes(2);
  });

  test('asks for the toss before it says the picker is put away, so the view keeps widening for it', () => {
    const m = openToyPicker(readyHud([dogChip('a', 'Nova'), dogChip('b', 'Juniper')]));
    click(byTestId(m.host, 'toy-rope'));
    expect(m.actions.tossToy).toHaveBeenCalledExactlyOnceWith('rope');
    expect(m.actions.choosingToy).toHaveBeenLastCalledWith(false);
    const tossed = m.actions.tossToy.mock.invocationCallOrder[0]!;
    const putAway = m.actions.choosingToy.mock.invocationCallOrder.at(-1)!;
    expect(tossed).toBeLessThan(putAway);
  });

  test('says the picker is put away when the whole drawer closes with it open', () => {
    const m = openToyPicker(readyHud([dogChip('a', 'Nova'), dogChip('b', 'Juniper')]));
    click(byTestId(m.host, 'care-open'));
    expect(m.actions.choosingToy).toHaveBeenLastCalledWith(false);
  });
});
