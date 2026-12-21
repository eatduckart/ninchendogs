import { useSignal } from '@preact/signals';
import type { RefObject } from 'preact';
import { useId, useLayoutEffect, useRef } from 'preact/hooks';
import { ITEM_IDS, type ItemId } from '../../game/ids';
import { PIECES } from '../../game/items';
import { en } from '../../strings/en';
import { BottomSheet } from '../sheet/BottomSheet';

const text = en.shop;

export interface ShopRow {
  readonly id: ItemId;
  readonly name: string;
  readonly price: number;
  readonly owned: number;
}

export function shopRows(ownedCount: (id: ItemId) => number): readonly ShopRow[] {
  return ITEM_IDS.map(id => {
    const { labelKey, price } = PIECES[id];
    return { id, name: en.items[labelKey], price, owned: ownedCount(id) };
  });
}

interface ShopProps {
  readonly rows: readonly ShopRow[];
  readonly balance: number;
  readonly onBuy: (id: ItemId) => void;
  readonly onClose: () => void;
  readonly returnFocus?: RefObject<HTMLElement>;
}

export function ShopSheet({ rows, balance: amount, onBuy, onClose, returnFocus }: ShopProps) {
  const prefix = useId();
  const balance = Math.max(0, amount);
  const question = useSignal<ShopRow | null>(null);
  const asked = question.value;
  const list = useRef<HTMLUListElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const current = asked && rows.find(row => row.id === asked.id);
  const valid = !!current && current.price <= balance && current.price === asked.price &&
    current.name === asked.name && current.owned === asked.owned;
  const dismiss = () => {
    question.value = null;
    if (opener.current?.isConnected) opener.current.focus();
    else (list.current?.querySelector('button') ?? list.current?.closest('dialog')?.querySelector('button'))?.focus();
  };
  // Reordering can keep a question. A different offer needs its own confirmation.
  useLayoutEffect(() => {
    if (!asked) return;
    if (valid) {
      cancel.current?.focus();
      return;
    }
    // Keep focus if the player already moved to another button.
    const dialog = list.current?.closest('dialog');
    if (dialog?.contains(dialog.ownerDocument.activeElement)) question.value = null;
    else dismiss();
  }, [asked, valid]);

  return (
    <BottomSheet title={text.title} closeLabel={text.close} onClose={onClose} returnFocus={returnFocus}>
      <p class="nd-shop-balance nd-minor">{text.balance(balance)}</p>
      <ul ref={list} class="nd-shop" role="list" onKeyDown={event => {
        if (asked && event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          dismiss();
        }
      }}>
        {rows.map((row, index) => {
          const details = `${prefix}-${index}`;
          const prompt = `${details}-question`;
          const available = balance >= row.price;
          const open = valid && current === row;
          return (
            <li key={row.id}>
              <div>
                <h3 class="nd-minor">{row.name}</h3>
                <div class="nd-shop-details" id={details}>
                  <p>{text.price(row.price)}</p>
                  <p class="nd-helper">{text.owned(row.owned)}</p>
                  {!available && <p class="nd-status">{text.aboveBalance}</p>}
                </div>
              </div>
              <button
                type="button"
                class="nd-button"
                aria-label={text.buyPiece(row.name)}
                aria-describedby={details}
                aria-disabled={!available || undefined}
                aria-expanded={open}
                onClick={event => {
                  if (!available) return;
                  if (open) return dismiss();
                  opener.current = event.currentTarget;
                  question.value = { ...row };
                }}
              >
                {text.buy}
              </button>
              {open && (
                <div class="nd-section" role="group" aria-labelledby={prompt}>
                  <p id={prompt}>{text.ask(row.name, row.price)}</p>
                  <div class="nd-actions">
                    <button ref={cancel} type="button" class="nd-button" data-variant="outline"
                      aria-describedby={prompt} onClick={dismiss}>{text.cancel}</button>
                    <button type="button" class="nd-button" aria-describedby={prompt} onClick={() => {
                      if (question.peek() !== asked || !available) return;
                      dismiss();
                      onBuy(row.id);
                    }}>{text.confirm}</button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </BottomSheet>
  );
}
