// @vitest-environment happy-dom
import { act } from 'preact/test-utils';
import { afterEach, describe, expect, it } from 'vitest';
import { ITEM_IDS, type ItemId } from '../../game/ids';
import { en } from '../../strings/en';
import { byTestId, click, dogChip, mountApp, readyHud, settle } from '../test-harness';
import type { ShopView } from '../types';

type Mounted = ReturnType<typeof mountApp>;
const none = Object.fromEntries(ITEM_IDS.map((id) => [id, 0])) as Record<ItemId, number>;
const view = (extra: Partial<ShopView> = {}): ShopView => ({ visit: 1, balance: 10, owned: none, ...extra });
const dogs = [dogChip('a', 'Nova'), dogChip('b', 'Juniper')];
let m: Mounted;

function mount(shop?: ShopView | null) {
  m = mountApp({ hud: readyHud(dogs, shop === undefined ? {} : { shop }) });
}
const choices = () => [...m.host.querySelectorAll('.nd-tray [data-testid]')].map((el) => el.getAttribute('data-testid'));
const sheet = () => m.host.querySelector('dialog[open]');
function openShop() {
  click(byTestId(m.host, 'care-open'));
  click(byTestId(m.host, 'care-shop'));
}
const buy = (id: ItemId) => {
  click(byTestId(m.host, `shop-${id}`).querySelector('button')!);
  click(byTestId(m.host, 'shop-confirm'));
};

afterEach(() => m.unmount());

describe('where the shop opens', () => {
  const usual = ['care-food', 'care-water', 'care-toy', 'care-call'];

  it.each([undefined, null])('leaves the Care drawer exactly as it is with a reading of %s', (shop) => {
    mount(shop);
    click(byTestId(m.host, 'care-open'));
    expect(choices()).toEqual(usual);
    expect(m.host.querySelector('.nd-tray')?.hasAttribute('data-choices')).toBe(false);
    expect(m.host.textContent).not.toContain(en.care.shop);
  });

  it('comes last in the drawer and opens in one press, with no figure outside the sheet', () => {
    mount(view());
    expect(m.host.textContent).not.toMatch(/\d/);
    click(byTestId(m.host, 'care-open'));
    expect(choices()).toEqual([...usual, 'care-shop']);
    expect(byTestId(m.host, 'care-shop').textContent).toBe(en.care.shop);
    expect(m.host.querySelector('.nd-care-area')?.textContent).not.toMatch(/\d/);
    // Nothing changes on the way to the sheet when a piece comes within reach.
    const before = m.host.innerHTML;
    act(() => { m.hud.value = { ...m.hud.value, shop: view({ balance: 500 }) }; });
    expect(m.host.innerHTML).toBe(before);
    click(byTestId(m.host, 'care-shop'));
    expect(sheet()?.querySelector('h2')?.textContent).toBe(en.shop.title);
    expect(sheet()?.textContent).toContain(en.shop.balance(500));
    expect(m.host.querySelector('.nd-care-drawer')).toBeNull();
    expect(m.actions.buyPiece).not.toHaveBeenCalled();
  });

  it('stays last beside a room to arrange, six choices in all', () => {
    mount(view());
    act(() => { m.hud.value = { ...m.hud.value, canArrange: true }; });
    click(byTestId(m.host, 'care-open'));
    expect(choices()).toEqual([...usual, 'care-arrange', 'care-shop']);
    expect(m.host.querySelector('.nd-tray')?.getAttribute('data-choices')).toBe('6');
  });

  it('closes back to the Care button', () => {
    mount(view());
    openShop();
    click(m.host.querySelector(`[aria-label="${en.shop.close}"]`)!);
    expect(sheet()).toBeNull();
    expect(document.activeElement).toBe(byTestId(m.host, 'care-open'));
  });
});

describe('a purchase from the sheet', () => {
  it('sends one offer with the figures shown, then closes and lets the caption speak', async () => {
    mount(view({ visit: 7, owned: { ...none, 'book-stack': 2 } }));
    m.actions.buyPiece.mockReturnValue(true);
    openShop();
    buy('book-stack');
    expect(m.actions.buyPiece.mock.calls).toEqual([[{ visit: 7, id: 'book-stack', price: 3, owned: 2 }]]);
    expect(sheet()).toBeNull();
    expect(document.activeElement).toBe(byTestId(m.host, 'care-open'));
    const line = en.shop.inStorage(en.items['book-stack']);
    await settle(() => { m.hud.value = { ...m.hud.value, caption: line }; });
    expect(m.host.querySelector('.nd-caption')?.textContent).toBe(line);
    expect(m.host.querySelector(':scope > .nd-sr-only[role="status"]')?.textContent).toBe(line);
  });

  it('hands over to the tray with the piece in hand: focus on Place here, and one line read out', async () => {
    mount(view());
    m.actions.buyPiece.mockReturnValue(true);
    openShop();
    buy('linen-box');
    expect(sheet()).toBeNull();
    expect(document.activeElement).toBe(byTestId(m.host, 'care-open'));
    const live = () => m.host.querySelector(':scope > .nd-sr-only[role="status"]')?.textContent;
    const before = live();
    // The next frame's reading (shell/game.ts).
    const held = { piece: 'linen-box', copy: 1, inRoom: false, canPutAway: false, place: { number: 1, of: 4 } } as const;
    await settle(() => { m.hud.value = { ...m.hud.value, canArrange: true, arranging: { stored: [], room: [], held, note: null } }; });
    expect(document.activeElement).toBe(byTestId(m.host, 'arrange-place'));
    expect(before).toBe('');
    expect(live()).toBe(`${en.items['linen-box']}. ${en.arrange.tapSquare}`);
    expect(m.host.querySelector('.nd-caption')?.textContent).toBe('');
    await settle(() => { m.hud.value = { ...m.hud.value, arranging: null }; });
    expect(document.activeElement).toBe(byTestId(m.host, 'care-open'));
  });

  it('stays open with the new figures when the offer is out of date', async () => {
    mount(view());
    openShop();
    m.actions.buyPiece.mockImplementation(() => {
      m.hud.value = { ...m.hud.value, shop: view({ visit: 2, balance: 6, owned: { ...none, 'linen-box': 1 } }) };
      return false;
    });
    click(byTestId(m.host, 'shop-linen-box').querySelector('button')!);
    await settle(() => byTestId(m.host, 'shop-confirm').click());
    expect(sheet()?.textContent).toContain(en.shop.changed);
    expect(sheet()?.textContent).toContain(en.shop.balance(6));
    expect(byTestId(m.host, 'sheet-live').textContent).toBe(en.shop.changed);
    expect(m.host.querySelector('[role="group"][aria-labelledby$="question"]')).toBeNull();
  });

  it('offers nothing while the figure is withheld', () => {
    mount(view({ balance: null }));
    openShop();
    expect(sheet()?.textContent).toContain(en.shop.balanceNotReady);
    for (const id of ITEM_IDS) click(byTestId(m.host, `shop-${id}`).querySelector('button')!);
    expect(m.host.querySelector('[data-testid="shop-confirm"]')).toBeNull();
    expect(m.actions.buyPiece).not.toHaveBeenCalled();
  });
});
