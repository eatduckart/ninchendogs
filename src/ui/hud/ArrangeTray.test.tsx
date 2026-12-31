// @vitest-environment happy-dom
import { act } from 'preact/test-utils';
import { afterEach, describe, expect, test } from 'vitest';
import { en } from '../../strings/en';
import { collectStrings, lintText } from '../../strings/lint';
import { byTestId, click, dogChip, mountApp, readyHud, settle } from '../test-harness';
import type { ArrangingView, HudModel } from '../types';

const dogs = [dogChip('a', 'Nova'), dogChip('b', 'Juniper')];
const choosing: ArrangingView = {
  stored: [{ item: 'linen-box', count: 1 }, { item: 'round-weave', count: 3 }], room: [{ piece: 'low-shelf', copy: 1 }], held: null, note: null,
};
const holding: ArrangingView = {
  ...choosing, held: { piece: 'low-shelf', copy: 1, inRoom: true, canPutAway: true, place: { number: 1, of: 2 } },
};

let app: ReturnType<typeof mountApp> | null = null;
afterEach(() => {
  app?.unmount();
  app = null;
});
const mount = (extra: Partial<HudModel>) => (app = mountApp({ hud: readyHud(dogs, extra) }));
const show = (arranging: ArrangingView | null) => act(() => { app!.hud.value = { ...app!.hud.value, arranging }; });
const key = (name: string) => act(() => {
  document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }));
});

describe('the way in', () => {
  test('is the last choice in the Care drawer, only while there is something to arrange', () => {
    const m = mount({});
    click(byTestId(m.host, 'care-open'));
    expect(m.host.querySelector('[data-testid="care-arrange"]')).toBeNull();
    act(() => { m.hud.value = { ...m.hud.value, canArrange: true }; });
    const choices = [...m.host.querySelectorAll('.nd-tray button')];
    const way = byTestId(m.host, 'care-arrange');
    expect(choices.at(-1)).toBe(way);
    expect(choices).toHaveLength(5);
    // One short word, so every choice keeps to one row. Its name says what it does.
    expect(way.textContent).toBe(en.care.arrange);
    expect(way.getAttribute('aria-label')).toBe(en.arrange.title);
    expect(en.arrange.title.toLowerCase()).toContain(en.care.arrange.toLowerCase());
    expect(m.host.querySelector('.nd-tray')?.getAttribute('data-choices')).toBe('5');
    click(way);
    expect(m.actions.arrange).toHaveBeenCalledExactlyOnceWith({ kind: 'open' });
  });

  test('takes the place of Care in the same measured space, and gives it back with focus', () => {
    const m = mount({ canArrange: true });
    const area = m.host.querySelector('.nd-care-area');
    click(byTestId(m.host, 'care-open'));
    show(choosing);
    expect(m.host.querySelector('.nd-care-area')).toBe(area);
    expect(m.host.querySelector('[data-testid="care-open"]')).toBeNull();
    expect(document.activeElement).toBe(byTestId(m.host, 'arrange-bring-linen-box'));
    click(byTestId(m.host, 'arrange-done'));
    expect(m.actions.arrange).toHaveBeenLastCalledWith({ kind: 'done' });
    show(null);
    expect(m.host.querySelector('.nd-care-area')).toBe(area);
    const care = byTestId(m.host, 'care-open');
    expect(care.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(care);
  });
});

describe('the tray', () => {
  test('lists storage and the room, each in words', () => {
    const m = mount({ arranging: choosing });
    const texts = [...m.host.querySelectorAll('.nd-arrange-pieces button')].map((b) => b.textContent);
    expect(texts).toEqual(['Linen box Bring out', 'Round woven mat Bring out 1 of 3', 'Low shelf In the room']);
    click(byTestId(m.host, 'arrange-bring-round-weave'));
    expect(m.actions.arrange).toHaveBeenLastCalledWith({ kind: 'bring-out', item: 'round-weave' });
    click(byTestId(m.host, 'arrange-pick-low-shelf-1'));
    expect(m.actions.arrange).toHaveBeenLastCalledWith({ kind: 'pick', piece: 'low-shelf', copy: 1 });
  });

  test('has a button for every step with a piece in hand', () => {
    const m = mount({ arranging: choosing });
    show(holding);
    expect(document.activeElement).toBe(byTestId(m.host, 'arrange-place'));
    const steps = [['previous', { kind: 'mark', by: -1 }], ['next', { kind: 'mark', by: 1 }], ['place', { kind: 'place' }],
      ['turn', { kind: 'turn' }], ['put-away', { kind: 'put-away' }], ['back', { kind: 'let-be' }], ['done', { kind: 'done' }]] as const;
    for (const [id, step] of steps) {
      click(byTestId(m.host, `arrange-${id}`));
      expect(m.actions.arrange).toHaveBeenLastCalledWith(step);
    }
  });

  test('offers Put away for a bought piece in the room only, and keeps blocked steps in focus reach', () => {
    const bed = { piece: 'bed-1', copy: 1, inRoom: true, canPutAway: false, place: null } as const;
    const m = mount({ arranging: { ...choosing, held: bed, note: 'noSpace' } });
    expect(m.host.querySelector('[data-testid="arrange-put-away"]')).toBeNull();
    expect(byTestId(m.host, 'arrange-tray').textContent).toContain('Linen bed');
    expect(byTestId(m.host, 'arrange-line').textContent).toBe(en.arrange.noSpace);
    for (const id of ['arrange-place', 'arrange-next', 'arrange-previous']) {
      const button = byTestId(m.host, id);
      expect(button.getAttribute('aria-disabled')).toBe('true');
      click(button);
    }
    expect(m.actions.arrange).not.toHaveBeenCalled();
  });

  test('reads its buttons from what is offered, whatever the last answer was', () => {
    const at = (inRoom: boolean, place: { number: number; of: number } | null, extra = {}) =>
      ({ piece: 'low-shelf', copy: 1, inRoom, canPutAway: inRoom, place, ...extra }) as const;
    const rug = { ...at(true, null), piece: 'rug', canPutAway: false } as const;
    const states = [
      ['from storage, one of many', at(false, { number: 2, of: 3 }), [], true, true],
      ['from storage, the only one', at(false, { number: 1, of: 1 }), [], false, true],
      ['from storage, none offered', at(false, null), [], false, false],
      ['in the room, one of many', at(true, { number: 1, of: 2 }), choosing.room, true, true],
      ['in the room, the only one', at(true, { number: 1, of: 1 }), choosing.room, false, true],
      ['in the room, none marked', at(true, null), choosing.room, true, false],
      ['an original with somewhere to go, none marked', rug, [{ piece: 'rug', copy: 1 }], true, false],
      ['an original with nowhere to go', rug, choosing.room, false, false],
    ] as const;
    const notes = [null, 'limit', 'inUse', 'noSpace', 'elsewhere', 'placed', 'turned', 'stored', 'notReady'] as const satisfies readonly ArrangingView['note'][];
    const m = mount({ arranging: choosing });
    for (const [state, held, room, steps, place] of states) for (const note of notes) {
      show({ stored: [], room, held, note });
      m.actions.arrange.mockClear();
      const on = (id: string) => {
        const button = byTestId(m.host, `arrange-${id}`), before = m.actions.arrange.mock.calls.length;
        click(button);
        const pressed = m.actions.arrange.mock.calls.length > before;
        expect(button.getAttribute('aria-disabled') === 'true', `${state}, ${note}, ${id}`).toBe(!pressed);
        return pressed;
      };
      expect([on('previous'), on('next'), on('place')], `${state}, ${note}`).toEqual([steps, steps, place]);
      expect(byTestId(m.host, 'arrange-line').textContent).toBe(note ? en.arrange[note] : en.arrange.tapSquare);
    }
  });

  test('tells two of the same piece apart once both are in the room, in the list, in hand and read out', async () => {
    const one = { piece: 'linen-box', copy: 1 } as const, two = { piece: 'linen-box', copy: 2 } as const;
    const m = mount({ arranging: { stored: [{ item: 'linen-box', count: 1 }], room: [one], held: null, note: null } });
    const names = () => [...m.host.querySelectorAll('.nd-arrange-pieces button')].map((b) => b.textContent);
    const name = () => m.host.querySelector('.nd-arrange-name')!.textContent;
    const live = () => m.host.querySelector('.nd-sr-only[role="status"]')!.textContent;
    await settle(() => {});
    // One in storage and one in the room are told apart by their second line.
    expect(names()).toEqual(['Linen box Bring out', 'Linen box In the room']);
    const from = { inRoom: false, canPutAway: false, place: { number: 1, of: 2 } } as const;
    show({ stored: [{ item: 'linen-box', count: 1 }], room: [one], held: { ...two, ...from }, note: null });
    await settle(() => {});
    expect(name()).toBe('Linen box 2');
    expect(live()).toBe(`Linen box 2. ${en.arrange.tapSquare}`);
    show({ stored: [], room: [one, two, { piece: 'low-shelf', copy: 1 }], held: null, note: null });
    expect(names()).toEqual(['Linen box 1 In the room', 'Linen box 2 In the room', 'Low shelf In the room']);
    show({ stored: [], room: [one, two], held: { ...one, inRoom: true, canPutAway: true, place: null }, note: 'placed' });
    expect(name()).toBe('Linen box 1');
    show({ stored: [{ item: 'linen-box', count: 1 }], room: [two], held: { ...two, inRoom: true, canPutAway: true, place: null }, note: null });
    expect(name()).toBe('Linen box');
    expect(lintText(en.arrange.copyOf(en.items['linen-box'], 2))).toEqual([]);
  });

  test('a key held down takes one step, and none where the tray has just appeared', () => {
    const m = mount({ arranging: holding });
    for (const id of ['arrange-place', 'arrange-turn', 'arrange-next', 'arrange-put-away', 'arrange-back', 'arrange-done']) {
      byTestId(m.host, id).focus();
      for (const name of ['Enter', ' ']) {
        const press = (repeat: boolean) => {
          const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, repeat });
          act(() => { document.activeElement!.dispatchEvent(event); });
          return event.defaultPrevented;
        };
        // The browser turns a key press into a click unless it is prevented.
        expect([press(false), press(true), press(true)], id).toEqual([false, true, true]);
      }
    }
    m.actions.arrange.mockClear();
    byTestId(m.host, 'arrange-turn').focus();
    act(() => { document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, repeat: true })); });
    expect(m.actions.arrange).not.toHaveBeenCalled();
  });

  test('after a set-down nothing is marked, and Previous and Next still lead on', () => {
    const m = mount({ arranging: holding });
    click(byTestId(m.host, 'arrange-place'));
    const set: ArrangingView = { ...holding, held: { ...holding.held!, place: null }, note: 'placed' };
    show(set);
    m.actions.arrange.mockClear();
    const place = byTestId(m.host, 'arrange-place');
    expect(document.activeElement).toBe(place);
    expect(place.getAttribute('aria-disabled')).toBe('true');
    click(place);
    expect(m.actions.arrange).not.toHaveBeenCalled();
    for (const [id, by] of [['arrange-next', 1], ['arrange-previous', -1]] as const) {
      expect(byTestId(m.host, id).getAttribute('aria-disabled')).toBeNull();
      click(byTestId(m.host, id));
      expect(m.actions.arrange).toHaveBeenLastCalledWith({ kind: 'mark', by });
    }
    // Chosen from the list, a piece in the room has no marked place either: the keys start on Next.
    show(choosing);
    show({ ...set, note: null });
    expect(document.activeElement).toBe(byTestId(m.host, 'arrange-next'));
  });

  test('leaves the keys where they are when it closes behind Settings', () => {
    const m = mount({ arranging: holding });
    click(byTestId(m.host, 'open-settings'));
    const inside = m.host.querySelector<HTMLElement>('dialog button')!;
    inside.focus();
    show(null);
    expect(document.activeElement).toBe(inside);
  });

  test('Escape lets the piece be first, then finishes', () => {
    const m = mount({ arranging: holding });
    byTestId(m.host, 'arrange-turn').focus();
    key('Escape');
    expect(m.actions.arrange).toHaveBeenLastCalledWith({ kind: 'let-be' });
    show(choosing);
    key('Escape');
    expect(m.actions.arrange).toHaveBeenLastCalledWith({ kind: 'done' });
  });

  test('reads out each answer, and a place only when the player stepped to it', async () => {
    const m = mount({ arranging: holding });
    const live = async () => {
      await Promise.resolve();
      return m.host.querySelector('.nd-sr-only[role="status"]')!.textContent;
    };
    show({ ...holding, note: 'placed' });
    expect(await live()).toContain('Low shelf. In place.');
    // A dog walks off a square: more places, nothing said.
    show({ ...holding, note: 'placed', held: { ...holding.held!, place: { number: 2, of: 3 } } });
    expect(await live()).not.toContain('Place 2');
    m.actions.arrange.mockImplementation(() => show({ ...holding, note: 'placed', held: { ...holding.held!, place: { number: 3, of: 3 } } }));
    click(byTestId(m.host, 'arrange-next'));
    expect(await live()).toContain('Place 3 of 3');
  });

  test('keeps the next place quiet after a step that marked none', async () => {
    const none: ArrangingView = { ...holding, held: { ...holding.held!, place: null }, note: 'elsewhere' };
    const m = mount({ arranging: none });
    const live = () => m.host.querySelector('.nd-sr-only[role="status"]')!.textContent;
    for (const id of ['arrange-next', 'arrange-previous']) {
      // Every place is taken, so the reason is read out again and nothing is marked.
      await settle(() => byTestId(m.host, id).click());
      expect(live()).toContain(en.arrange.elsewhere);
      // Another piece comes to hand, with a place of its own.
      await settle(() => show({ ...choosing, held: { piece: 'linen-box', copy: 1, inRoom: false, canPutAway: false, place: { number: 1, of: 4 } } }));
      expect(live()).toBe(`Linen box. ${en.arrange.tapSquare}`);
      await settle(() => show(none));
    }
  });

  test('starts the keys on the first button that answers', () => {
    mount({ arranging: choosing });
    const start = (view: Partial<NonNullable<ArrangingView['held']>>, room = choosing.room) => {
      show(choosing);
      show({ ...choosing, room, held: { ...holding.held!, ...view } });
      return document.activeElement?.getAttribute('data-testid');
    };
    expect(start({})).toBe('arrange-place');
    expect(start({ place: { number: 1, of: 1 } })).toBe('arrange-place');
    expect(start({ place: null })).toBe('arrange-next');
    // From storage with nothing offered, and an original with nowhere else to stand: Next is off.
    expect(start({ inRoom: false, canPutAway: false, place: null })).toBe('arrange-back');
    expect(start({ piece: 'rug', canPutAway: false, place: null })).toBe('arrange-back');
    expect(start({ piece: 'rug', canPutAway: false, place: null }, [{ piece: 'rug', copy: 1 }])).toBe('arrange-next');
  });

  test('reads an answer again when the same step is taken again', async () => {
    const turned: ArrangingView = { ...holding, note: 'turned' };
    const m = mount({ arranging: holding });
    m.actions.arrange.mockImplementation((step) => { if (step.kind === 'turn') m.hud.value = { ...m.hud.value, arranging: m.hud.value.arranging?.note ? m.hud.value.arranging : turned }; });
    const region = m.host.querySelector('.nd-sr-only[role="status"]')!;
    // The line the tray opened with goes first.
    await Promise.resolve();
    let said = 0;
    const watch = new MutationObserver((changes) => { said += changes.filter((c) => c.addedNodes.length > 0).length; });
    watch.observe(region, { childList: true });
    for (let i = 1; i <= 3; i++) {
      click(byTestId(m.host, 'arrange-turn'));
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(region.textContent).toBe('Low shelf. ' + en.arrange.turned);
      expect(said).toBe(i);
    }
    // Nothing is said again without a step.
    show({ ...turned });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(said).toBe(3);
    watch.disconnect();
  });

  test('every line reads gently', () => {
    for (const { path, text } of collectStrings(en.arrange)) expect(lintText(text), path).toEqual([]);
  });
});
