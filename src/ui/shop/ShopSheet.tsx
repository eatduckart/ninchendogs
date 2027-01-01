/**
 * The shop (gate G14): the balance, and one row for each piece with its price and how many this
 * home has. Buy asks once before anything is taken. The question belongs to the visit and the
 * figures it was asked with, so any change to them closes it. The balance shows only here.
 */
import { useSignal } from '@preact/signals';
import type { RefObject } from 'preact';
import { useId, useLayoutEffect, useRef } from 'preact/hooks';
import { ITEM_IDS, type ItemId } from '../../game/ids';
import { MAX_OWNED, PIECES } from '../../game/items';
import { en } from '../../strings/en';
import { useUi } from '../context';
import { BottomSheet } from '../sheet/BottomSheet';
import type { ShopOffer, ShopView } from '../types';
import { usePressGuard } from './usePressGuard';

const text = en.shop;

export interface ShopRow {
  readonly id: ItemId;
  readonly name: string;
  readonly price: number;
  readonly owned: number;
}

export function shopRows(owned: ShopView['owned']): readonly ShopRow[] {
  return ITEM_IDS.map(id => {
    const { labelKey, price } = PIECES[id];
    return { id, name: en.items[labelKey], price, owned: owned[id] };
  });
}

function buyState(row: ShopRow, balance: number | null) {
  if (row.owned >= MAX_OWNED) return { available: false, note: text.atLimit(MAX_OWNED) };
  if (balance === null) return { available: false, note: null };
  if (row.price <= balance) return { available: true, note: null };
  return { available: false, note: text.aboveBalance };
}

interface ShopProps {
  readonly visit: number;
  readonly rows: readonly ShopRow[];
  /** Null while the figure is not ready. It is never shown as zero. */
  readonly balance: number | null;
  /** False when the shop has moved on since the question was asked. */
  readonly onBuy: (offer: ShopOffer) => boolean;
  readonly onClose: () => void;
  readonly returnFocus?: RefObject<HTMLElement>;
}

export function ShopSheet({ visit, rows, balance: amount, onBuy, onClose, returnFocus }: ShopProps) {
  const { announce } = useUi();
  const prefix = useId();
  const balance = amount === null ? null : Math.max(0, amount);
  const question = useSignal<(ShopRow & { readonly visit: number }) | null>(null);
  const declined = useSignal(false);
  const asked = question.value;
  const list = useRef<HTMLUListElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const focused = list.current?.ownerDocument.activeElement;
  const current = asked && rows.find(row => row.id === asked.id);
  const valid = !!current && asked.visit === visit && buyState(current, balance).available &&
    current.price === asked.price && current.name === asked.name && current.owned === asked.owned;
  usePressGuard(visit);
  const dismiss = () => {
    question.value = null;
    if (opener.current?.isConnected) opener.current.focus();
    else (list.current?.querySelector('button') ?? list.current?.closest('dialog')?.querySelector('button'))?.focus();
  };
  // Reordering can keep a question. A different offer or visit needs its own confirmation.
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

  // Moving a keyed row can leave the browser focused on the page instead of its button.
  useLayoutEffect(() => {
    if (!(focused instanceof HTMLButtonElement) || !list.current?.contains(focused)) return;
    const doc = focused.ownerDocument;
    if (doc.activeElement === doc.body) focused.focus();
  }, [rows, focused]);

  const confirm = ({ id, price, owned }: ShopRow) => {
    dismiss();
    if (onBuy({ visit, id, price, owned })) return;
    declined.value = true;
    announce(text.changed);
  };

  return (
    <BottomSheet title={text.title} closeLabel={text.close} onClose={onClose} returnFocus={returnFocus}>
      <div class="nd-shop-top">
        {balance === null
          ? <p class="nd-status">{text.balanceNotReady}</p>
          : <p class="nd-shop-balance nd-minor">{text.balance(balance)}</p>}
        <p class="nd-helper">{text.source}</p>
      </div>
      {declined.value && <p class="nd-status">{text.changed}</p>}
      <ul ref={list} class="nd-shop" role="list"
        onKeyDown={event => {
          if (asked && event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            dismiss();
          }
        }}
      >
        {rows.map(row => {
          const details = `${prefix}-${row.id}`;
          const confirmation = `${details}-confirmation`;
          const prompt = `${details}-question`;
          const { available, note } = buyState(row, balance);
          const open = valid && current === row;
          return (
            <li key={row.id} data-testid={`shop-${row.id}`}>
              <div>
                <h3 class="nd-minor">{row.name}</h3>
                <div class="nd-shop-details" id={details}>
                  <p>{text.price(row.price)}</p>
                  <p class="nd-helper">{text.owned(row.owned)}</p>
                  {note && <p class="nd-status">{note}</p>}
                </div>
              </div>
              <button
                type="button"
                class="nd-button"
                data-variant="outline"
                aria-label={text.buyPiece(row.name)}
                aria-describedby={details}
                aria-disabled={!available || undefined}
                aria-expanded={open}
                aria-controls={open ? confirmation : undefined}
                onClick={event => {
                  if (!available) return;
                  if (open) return dismiss();
                  opener.current = event.currentTarget;
                  declined.value = false;
                  question.value = { ...row, visit };
                }}
              >
                {text.buy}
              </button>
              {open && (
                <div id={confirmation} class="nd-section" role="group" aria-labelledby={prompt}>
                  <p id={prompt}>{text.ask(row.name, row.price)}</p>
                  <div class="nd-actions">
                    <button ref={cancel} type="button" class="nd-button" data-variant="outline"
                      aria-describedby={prompt} onClick={dismiss}>{text.cancel}</button>
                    <button type="button" class="nd-button" data-testid="shop-confirm" aria-describedby={prompt} onClick={() => {
                      if (question.peek() === asked && available) confirm(row);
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
