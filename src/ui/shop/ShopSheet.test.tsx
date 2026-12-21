// @vitest-environment happy-dom
import { createRef, render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, expect, expectTypeOf, test, vi } from 'vitest';
import { ITEM_IDS, type ItemId } from '../../game/ids';
import { PIECES } from '../../game/items';
import { en } from '../../strings/en';
import { shopRows, ShopSheet, type ShopRow } from './ShopSheet';

vi.mock('../context', () => ({ useUi: () => ({ sheetLive: createRef() }) }));

const pieces: readonly ShopRow[] = [
  { id: ITEM_IDS[0], name: 'Blue box', price: 6, owned: 1 },
  { id: ITEM_IDS[1], name: 'Low table', price: 14, owned: 0 },
  { id: ITEM_IDS[2], name: 'Tall shelf', price: 12, owned: 2 },
  { id: ITEM_IDS[3], name: 'Striped rug', price: 10, owned: 0 },
  { id: ITEM_IDS[4], name: 'Small stool', price: 4, owned: 3 },
];

const host = document.createElement('div');
const opener = document.createElement('button');
const returnFocus = { current: opener };
const onBuy = vi.fn<(id: ItemId) => void>();
const onClose = vi.fn();
const show = (balance = 10, rows = pieces) => {
  if (!host.isConnected) document.body.append(opener, host);
  act(() => render(
    <ShopSheet rows={rows} balance={balance} onBuy={onBuy} onClose={onClose} returnFocus={returnFocus} />,
    host,
  ));
};
const buttons = () => [...host.querySelectorAll<HTMLButtonElement>('.nd-sheet-body button')];
const click = (button: HTMLButtonElement) => act(() => button.click());
const question = () => host.querySelector<HTMLElement>('[role="group"]');
const decision = () => [...question()!.querySelectorAll('button')];

afterEach(() => {
  act(() => render(null, host));
  host.remove();
  opener.remove();
  vi.clearAllMocks();
});

test('only shop pieces appear, with catalogue prices, labels and the current count for each id', () => {
  const counts = new Map(ITEM_IDS.map((id, index) => [id, index]));
  const ownedCount = (id: ItemId) => counts.get(id) ?? 0;
  const rows = shopRows(ownedCount);
  expect(rows.map(row => row.id)).toEqual(ITEM_IDS);
  const balance = PIECES[ITEM_IDS[0]].price;
  show(balance, rows);
  const list = host.querySelectorAll('li');
  expect(list).toHaveLength(ITEM_IDS.length);
  for (const [index, id] of ITEM_IDS.entries()) {
    const { labelKey, price } = PIECES[id];
    expect(list[index].querySelector('h3')?.textContent).toBe(en.items[labelKey]);
    expect(list[index].textContent).toContain(en.shop.price(price));
    expect(list[index].textContent).toContain(en.shop.owned(index));
    expect(buttons()[index].getAttribute('aria-disabled') === 'true').toBe(price > balance);
  }
  click(buttons()[0]);
  counts.set(ITEM_IDS[0], 2);
  show(balance, shopRows(ownedCount));
  expect(list[0].textContent).toContain(en.shop.owned(2));
  expect(question()).toBeNull();
  expect(onBuy).not.toHaveBeenCalled();
});

test('each shop id reaches Buy once even when the rows move before confirmation', () => {
  expectTypeOf<ShopRow['id']>().toEqualTypeOf<ItemId>();
  const rows = ITEM_IDS.map(id => ({ id, name: 'Sample piece', price: 1, owned: 0 }));
  const rotated = [...rows.slice(1), rows[0]];
  for (const [index, id] of ITEM_IDS.entries()) {
    show(1, rows);
    click(buttons()[index]);
    expect(onBuy).toHaveBeenCalledTimes(index);
    show(1, rotated);
    click(decision()[1]);
    expect(onBuy).toHaveBeenNthCalledWith(index + 1, id);
  }
  expect(onBuy).toHaveBeenCalledTimes(ITEM_IDS.length);
});

test('the shop sheet alone shows the current balance and a named choice per piece', () => {
  show();
  expect(host.querySelector('dialog[open] h2')?.textContent).toBe(en.shop.title);
  expect(host.querySelector('.nd-sheet-body')?.textContent).toContain(en.shop.balance(10));
  const rows = host.querySelectorAll('li');
  expect(rows).toHaveLength(5);
  pieces.forEach((piece, i) => {
    expect(rows[i].textContent).toContain(piece.name);
    expect(rows[i].textContent).toContain(en.shop.price(piece.price));
    expect(rows[i].textContent).toContain(en.shop.owned(piece.owned));
    expect(buttons()[i].textContent).toBe(en.shop.buy);
    expect(buttons()[i].getAttribute('aria-label')).toBe(en.shop.buyPiece(piece.name));
  });
  act(() => render(null, host));
  expect(document.body.textContent).not.toContain(en.shop.balance(10));
  expect(document.activeElement).toBe(opener);
});

test('Buy stays focusable with a short explanation when the price is above the balance', () => {
  show();
  const button = buttons()[1];
  expect(button.disabled).toBe(false);
  expect(button.getAttribute('aria-disabled')).toBe('true');
  button.focus();
  expect(document.activeElement).toBe(button);
  const ids = button.getAttribute('aria-describedby')!.split(' ');
  const details = ids.map(id => document.getElementById(id)?.textContent).join(' ');
  expect(details).toContain(en.shop.price(14));
  expect(details).toContain(en.shop.owned(0));
  expect(details).toContain(en.shop.aboveBalance);
  click(button);
  expect(onBuy).not.toHaveBeenCalled();
  expect(buttons()).toHaveLength(5);
  expect(buttons()[3].getAttribute('aria-disabled')).not.toBe('true');
  show(14);
  expect(buttons()[1]).toBe(button);
  expect(button.getAttribute('aria-disabled')).not.toBe('true');
  expect(button.closest('li')!.textContent).not.toContain(en.shop.aboveBalance);
});

test('an exact balance can buy once, after the question names the piece and price', () => {
  show();
  const buy = buttons()[3];
  click(buy);
  expect(onBuy).not.toHaveBeenCalled();
  expect(buy.getAttribute('aria-expanded')).toBe('true');
  expect(question()?.textContent).toContain(en.shop.ask(pieces[3].name, 10));
  const [cancel, confirm] = decision();
  expect(document.activeElement).toBe(cancel);
  expect(cancel.textContent).toBe(en.shop.cancel);
  expect(confirm.textContent).toBe(en.shop.confirm);
  expect(document.getElementById(confirm.getAttribute('aria-describedby')!)?.textContent)
    .toBe(en.shop.ask(pieces[3].name, 10));
  act(() => {
    confirm.click();
    confirm.click();
  });
  expect(onBuy.mock.calls).toEqual([[ITEM_IDS[3]]]);
  expect(question()).toBeNull();
});

test.each(['button', 'Escape'])('closing the question by %s returns to the same piece', how => {
  show();
  const buy = buttons()[4];
  click(buy);
  const [cancel] = decision();
  if (how === 'button') click(cancel);
  else {
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    act(() => { cancel.dispatchEvent(escape); });
    expect(escape.defaultPrevented).toBe(true);
  }
  expect(question()).toBeNull();
  expect(document.activeElement).toBe(buy);
  expect(buy.getAttribute('aria-expanded')).toBe('false');
  expect(onClose).not.toHaveBeenCalled();
  expect(onBuy).not.toHaveBeenCalled();
});

test.each(['balance', 'price', 'name', 'count', 'row'])('an updated %s cannot reuse a previous question', change => {
  show();
  const buy = buttons()[0];
  click(buy);
  const [, confirm] = decision();
  const first = { ...pieces[0] };
  if (change === 'price') first.price += 1;
  if (change === 'name') first.name = 'Round box';
  if (change === 'count') first.owned += 1;
  show(change === 'balance' ? 2 : 10, change === 'row' ? pieces.slice(1) : [first, ...pieces.slice(1)]);
  expect(question()).toBeNull();
  expect(document.activeElement).toBe(buttons()[0]);
  click(confirm);
  show();
  expect(question()).toBeNull();
  expect(onBuy).not.toHaveBeenCalled();
});

test('only the selected piece asks and a reorder keeps that piece by id', () => {
  show();
  const [one, , , , other] = buttons();
  click(one);
  const [, previous] = decision();
  click(other);
  expect(host.querySelectorAll('[role="group"]')).toHaveLength(1);
  show(12, [...pieces].reverse());
  expect(question()?.textContent).toContain(en.shop.ask(pieces[4].name, pieces[4].price));
  click(previous);
  expect(onBuy).not.toHaveBeenCalled();
  click(decision()[1]);
  expect(onBuy.mock.calls).toEqual([[ITEM_IDS[4]]]);
});

test('the balance shown in the sheet stops at zero', () => {
  show(-1);
  expect(host.querySelector('.nd-shop-balance')?.textContent).toBe(en.shop.balance(0));
  for (const button of buttons()) expect(button.getAttribute('aria-disabled')).toBe('true');
  expect(onBuy).not.toHaveBeenCalled();
});

test('a balance update leaves the close button in focus and a larger balance makes no purchase', () => {
  show();
  click(buttons()[0]);
  const close = host.querySelector<HTMLButtonElement>('.nd-sheet-head button')!;
  close.focus();
  show(0);
  expect(question()).toBeNull();
  expect(document.activeElement).toBe(close);
  show(20);
  expect(question()).toBeNull();
  expect(onBuy).not.toHaveBeenCalled();
  click(close);
  expect(onClose).toHaveBeenCalledOnce();
});
