// @vitest-environment happy-dom
import { createRef, render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, describe, expect, expectTypeOf, test, vi } from 'vitest';
import { ITEM_IDS, type ItemId } from '../../game/ids';
import type { ShopOffer, ShopView } from '../types';
import { MAX_OWNED, PIECES } from '../../game/items';
import { en } from '../../strings/en';
import { shopRows, ShopSheet, type ShopRow } from './ShopSheet';

const announce = vi.hoisted(() => vi.fn<(text: string) => void>());
vi.mock('../context', () => ({ useUi: () => ({ sheetLive: createRef(), announce }) }));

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
const onBuy = vi.fn<(offer: ShopOffer) => boolean>(() => true);
/** The ids offered so far, in order. */
const bought = () => onBuy.mock.calls.map(([offer]) => offer.id);
const onClose = vi.fn();
const show = (balance: number | null = 10, rows = pieces, visit = 1) => {
  if (!host.isConnected) document.body.append(opener, host);
  act(() => render(
    <ShopSheet visit={visit} rows={rows} balance={balance} onBuy={onBuy} onClose={onClose} returnFocus={returnFocus} />,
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
  const counts = Object.fromEntries(ITEM_IDS.map((id, index) => [id, index])) as Record<ItemId, number>;
  const rows = shopRows(counts);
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
  show(balance, shopRows({ ...counts, [ITEM_IDS[0]]: 2 }));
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
    expect(onBuy).toHaveBeenNthCalledWith(index + 1, { visit: 1, id, price: 1, owned: 0 });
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

const atCount = (count: number) => shopRows(
  Object.fromEntries(ITEM_IDS.map((id, index) => [id, index ? 0 : count])) as ShopView['owned'],
);

test('a home with 98 copies can ask for one more of that piece', () => {
  show(PIECES[ITEM_IDS[0]].price, atCount(98));
  click(buttons()[0]);
  expect(onBuy).not.toHaveBeenCalled();
  click(decision()[1]);
  expect(bought()).toEqual([ITEM_IDS[0]]);
});

test.each([0, 100])('at 99 copies only the limit explains Buy with a balance of %i', balance => {
  show(balance, atCount(99));
  const [buy, other] = buttons();
  expect(buy.disabled).toBe(false);
  expect(buy.getAttribute('aria-disabled')).toBe('true');
  buy.focus();
  expect(document.activeElement).toBe(buy);
  const details = document.getElementById(buy.getAttribute('aria-describedby')!)!;
  expect(details.textContent).toContain(en.shop.atLimit(MAX_OWNED));
  expect(details.textContent).not.toContain(en.shop.aboveBalance);
  expect(other.getAttribute('aria-disabled') === 'true').toBe(balance === 0);
  click(buy);
  expect(question()).toBeNull();
  expect(onBuy).not.toHaveBeenCalled();
});

test('reaching 99 copies closes the question and prevents a pending purchase', () => {
  show(100, atCount(98));
  const [buy] = buttons();
  click(buy);
  const [, confirm] = decision();
  confirm.focus();
  show(100, atCount(99));
  expect(question()).toBeNull();
  expect(document.activeElement).toBe(buy);
  expect(buy.getAttribute('aria-disabled')).toBe('true');
  click(confirm);
  click(buy);
  expect(question()).toBeNull();
  expect(onBuy).not.toHaveBeenCalled();
});

test('a tap interrupted at the limit cannot open the question under the finger', () => {
  show(100, atCount(98));
  const [first, next] = buttons();
  click(first);
  const [, confirm] = decision();
  confirm.focus();
  const press = (button: HTMLButtonElement) => {
    button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch' }));
  };
  const release = (button: HTMLButtonElement) => act(() => {
    button.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'touch' }));
    const mouse = { bubbles: true, cancelable: true, detail: 1 };
    if (button.dispatchEvent(new MouseEvent('mousedown', mouse))) button.focus();
    button.dispatchEvent(new MouseEvent('click', mouse));
  });
  press(confirm);
  show(100, atCount(99));
  release(next);
  expect(question()).toBeNull();
  expect(document.activeElement).toBe(first);
  expect(onBuy).not.toHaveBeenCalled();
  press(next);
  release(next);
  expect(next.getAttribute('aria-controls')).toBe(question()?.id);
  expect(onBuy).not.toHaveBeenCalled();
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
  expect(bought()).toEqual([ITEM_IDS[3]]);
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

test('Buy points to its own question while expanded, including after the rows move', () => {
  show();
  const [buy] = buttons();
  expect(buy.hasAttribute('aria-controls')).toBe(false);
  click(buy);
  const id = buy.getAttribute('aria-controls');
  expect(id).toBeTruthy();
  expect(document.getElementById(id!)).toBe(question());
  expect(host.querySelectorAll('button[aria-controls]')).toHaveLength(1);
  show(10, [...pieces].reverse());
  expect(buy.getAttribute('aria-controls')).toBe(id);
  expect(document.getElementById(id!)).toBe(question());
  expect(buy.getAttribute('aria-expanded')).toBe('true');
  click(decision()[0]);
  expect(buy.getAttribute('aria-expanded')).toBe('false');
  expect(buy.hasAttribute('aria-controls')).toBe(false);
  expect(document.activeElement).toBe(buy);
  expect(onBuy).not.toHaveBeenCalled();
});

test.each(['Buy', 'Not now', 'Confirm purchase'])('moving the selected row keeps focus on %s', choice => {
  show();
  const [buy] = buttons();
  click(buy);
  const [cancel, confirm] = decision();
  const selected = choice === 'Buy' ? buy : choice === 'Not now' ? cancel : confirm;
  selected.focus();
  show(10, [...pieces.slice(1), pieces[0]]);
  expect(document.activeElement).toBe(selected);
  expect(buy.getAttribute('aria-controls')).toBe(question()?.id);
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
  expect(bought()).toEqual([ITEM_IDS[4]]);
});

test('while the wallet is not ready the sheet offers no balance or purchase', () => {
  show(null);
  expect(host.querySelector('.nd-shop-balance')).toBeNull();
  expect(host.textContent).toContain(en.shop.balanceNotReady);
  expect(host.textContent).not.toMatch(/You have/);
  expect(host.textContent).not.toContain(en.shop.aboveBalance);
  expect(buttons()).toHaveLength(pieces.length);
  for (const button of buttons()) {
    expect(button.getAttribute('aria-disabled')).toBe('true');
    button.focus();
    expect(document.activeElement).toBe(button);
    click(button);
    expect(question()).toBeNull();
  }
  expect(onBuy).not.toHaveBeenCalled();
  show(0);
  expect(host.querySelector('.nd-shop-balance')?.textContent).toBe(en.shop.balance(0));
  expect(host.textContent).toContain(en.shop.aboveBalance);
});

test('withdrawing the balance retires the question even if the same amount returns', () => {
  show();
  const [buy] = buttons();
  click(buy);
  const [, previous] = decision();
  previous.focus();
  show(null);
  expect(question()).toBeNull();
  expect(document.activeElement).toBe(buy);
  expect(host.textContent).not.toContain(en.shop.balance(10));
  expect(host.textContent).not.toContain(en.shop.aboveBalance);
  click(previous);
  show();
  click(previous);
  expect(question()).toBeNull();
  expect(onBuy).not.toHaveBeenCalled();
  click(buy);
  click(decision()[1]);
  expect(bought()).toEqual([pieces[0].id]);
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

describe('a change of visit with the same figures', () => {
  const pointer = (button: Element, type: string) =>
    act(() => { button.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerType: 'touch' })); });
  const lift = (button: HTMLButtonElement) => {
    pointer(button, 'pointerup');
    act(() => {
      const mouse = { bubbles: true, cancelable: true, detail: 1 };
      if (button.dispatchEvent(new MouseEvent('mousedown', mouse))) button.focus();
      button.dispatchEvent(new MouseEvent('click', mouse));
    });
  };
  /** Like a browser: Enter clicks on every key down, Space once on the way up. */
  const keyDown = (key: string, repeat = false) => act(() => {
    const target = document.activeElement as HTMLElement;
    const event = new KeyboardEvent('keydown', { key, repeat, bubbles: true, cancelable: true });
    if (target.dispatchEvent(event) && key === 'Enter') target.click();
  });
  const keyUp = (key: string) => act(() => {
    const target = document.activeElement as HTMLElement;
    if (target.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true, cancelable: true })) && key === ' ') target.click();
  });

  test('closes the question, settles focus on its piece and needs a fresh one', () => {
    show();
    const buy = buttons()[4];
    click(buy);
    const [, confirm] = decision();
    confirm.focus();
    show(10, pieces, 2);
    expect(question()).toBeNull();
    expect(document.activeElement).toBe(buy);
    click(confirm);
    expect(onBuy).not.toHaveBeenCalled();
    click(buy);
    click(decision()[1]);
    expect(onBuy.mock.calls).toEqual([[{ visit: 2, id: pieces[4].id, price: 4, owned: 3 }]]);
  });

  test.each(['the same piece', 'another piece'])('finishes a tap on Buy for %s without asking', which => {
    show();
    const button = buttons()[which === 'the same piece' ? 0 : 4];
    pointer(button, 'pointerdown');
    show(10, pieces, 2);
    lift(button);
    expect(question()).toBeNull();
    pointer(button, 'pointerdown');
    lift(button);
    expect(question()).not.toBeNull();
    expect(onBuy).not.toHaveBeenCalled();
  });

  test('finishes a tap on Confirm without buying or asking about the row now under it', () => {
    show();
    const [first, , , , other] = buttons();
    click(first);
    pointer(decision()[1], 'pointerdown');
    show(10, pieces, 2);
    lift(other);
    expect(question()).toBeNull();
    expect(document.activeElement).toBe(first);
    expect(onBuy).not.toHaveBeenCalled();
  });

  test('a cancelled touch leaves the next press free', () => {
    show();
    const buy = buttons()[0];
    pointer(buy, 'pointerdown');
    pointer(buy, 'pointercancel');
    show(10, pieces, 2);
    pointer(buy, 'pointerdown');
    lift(buy);
    expect(question()).not.toBeNull();
  });

  test('a held Enter acts once, then waits for a new press', () => {
    show();
    const buy = buttons()[0];
    buy.focus();
    keyDown('Enter');
    expect(document.activeElement).toBe(decision()[0]);
    for (let i = 0; i < 3; i++) keyDown('Enter', true);
    expect(question()).not.toBeNull();
    show(10, pieces, 2);
    expect(document.activeElement).toBe(buy);
    for (let i = 0; i < 3; i++) keyDown('Enter', true);
    expect(question()).toBeNull();
    keyUp('Enter');
    keyDown('Enter');
    expect(question()).not.toBeNull();
    expect(onBuy).not.toHaveBeenCalled();
  });

  test('Space pressed in the earlier visit does nothing on the way up', () => {
    show();
    const buy = buttons()[0];
    buy.focus();
    keyDown(' ');
    show(10, pieces, 2);
    keyUp(' ');
    expect(question()).toBeNull();
    keyDown(' ');
    keyUp(' ');
    expect(question()).not.toBeNull();
  });

  test('a key still held as the sheet closes does not press the button behind it', () => {
    const pressed = vi.fn();
    opener.addEventListener('click', pressed);
    show();
    click(buttons()[0]);
    decision()[1].focus();
    onBuy.mockImplementationOnce(() => {
      render(null, host);
      return true;
    });
    keyDown('Enter');
    expect(bought()).toEqual([pieces[0].id]);
    expect(document.activeElement).toBe(opener);
    keyDown('Enter', true);
    keyDown('Enter', true);
    expect(pressed).not.toHaveBeenCalled();
    keyUp('Enter');
    keyDown('Enter');
    expect(pressed).toHaveBeenCalledOnce();
    opener.removeEventListener('click', pressed);
  });
});

test('an offer that is not taken says so calmly and keeps the sheet for a new choice', () => {
  onBuy.mockReturnValueOnce(false);
  show();
  const buy = buttons()[0];
  click(buy);
  click(decision()[1]);
  expect(host.textContent).toContain(en.shop.changed);
  expect(announce.mock.calls).toEqual([[en.shop.changed]]);
  expect(question()).toBeNull();
  expect(document.activeElement).toBe(buy);
  click(buy);
  expect(host.textContent).not.toContain(en.shop.changed);
});

test('the line after a purchase names the piece and where it is, in plain words', () => {
  expect(ITEM_IDS.map((id) => en.shop.inStorage(en.items[id]))).toEqual([
    'The linen box is in storage.', 'The stack of books is in storage.', 'The low shelf is in storage.',
    'The striped runner is in storage.', 'The round woven mat is in storage.',
  ]);
  const lines = Object.values(en.shop).map((line) => typeof line === 'string' ? line : String((line as (...a: never[]) => string)('linen box' as never, 4 as never)));
  for (const line of lines) expect(line).not.toMatch(/\b(wait\w*|gone|left|leave|last|lost|miss\w*|remove\w*|replace\w*|reset|delete\w*|failed|out)\b/i);
});

test('the balance, each price and the question say dollars in words, one for a single one', () => {
  expect([0, 1, 10].map(en.shop.balance)).toEqual(['You have 0\u00a0dollars', 'You have 1\u00a0dollar', 'You have 10\u00a0dollars']);
  expect([1, 3].map(en.shop.price)).toEqual(['1\u00a0dollar', '3\u00a0dollars']);
  expect(en.shop.ask('Stack of books', 3)).toBe('Buy the stack of books for 3\u00a0dollars?');
  expect(en.shop.ask('Round woven mat', 1)).toBe('Buy the round woven mat for 1\u00a0dollar?');
  show(10, shopRows({ ...Object.fromEntries(ITEM_IDS.map(id => [id, 0])) } as ShopView['owned']));
  // The same words reach the eye and the screen reader, and no sign for money shows.
  ITEM_IDS.forEach((id, i) => {
    const words = `${PIECES[id].price}\u00a0dollars`;
    const buy = buttons()[i];
    expect(document.getElementById(buy.getAttribute('aria-describedby')!)?.querySelector('p')?.textContent).toBe(words);
  });
  expect(host.textContent).not.toMatch(/[$€£¥]|Balance|Price/);
});

test.each([10, 0, null])('one short line under the heading says where dollars come from, with a balance of %s', balance => {
  show(balance);
  const body = host.querySelector('.nd-sheet-body')!;
  const line = [...body.querySelectorAll('p')].filter(p => p.textContent === en.shop.source);
  expect(line).toHaveLength(1);
  // It comes before the pieces and names only what adds to the balance.
  expect(line[0].compareDocumentPosition(body.querySelector('ul')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(en.shop.source).toBe('Dollars come from caring for the dogs: meals, water, petting and games.');
});

test('the shop never hurries anyone or speaks of real money', () => {
  const lines = Object.values(en.shop).map(line => typeof line === 'string' ? line : String((line as (...a: never[]) => string)('linen box' as never, 4 as never)));
  for (const line of lines) expect(line).not.toMatch(/\b(earn|more care|soon|hurry|today only|deal|offer|save up|pay|card|real|streak|daily)\b|[$€£¥]/i);
});
