import type { RefObject } from 'preact';
import { useComputed } from '@preact/signals';
import { useUi } from '../context';
import { shopRows, ShopSheet } from './ShopSheet';

/** The sheet over the running home. An accepted piece closes it, and the caption says where the piece is. */
export function Shop({ onClose, returnFocus }: {
  readonly onClose: () => void;
  readonly returnFocus: RefObject<HTMLElement>;
}) {
  const { hud, actions } = useUi();
  const shop = useComputed(() => hud.value.shop).value;
  if (!shop) return null;
  return (
    <ShopSheet
      visit={shop.visit}
      balance={shop.balance}
      rows={shopRows(shop.owned)}
      onBuy={offer => {
        const accepted = actions.buyPiece(offer);
        if (accepted) onClose();
        return accepted;
      }}
      onClose={onClose}
      returnFocus={returnFocus}
    />
  );
}
