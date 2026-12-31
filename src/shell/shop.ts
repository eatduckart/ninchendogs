/**
 * The shop's side of the save (gate G14): what the sheet shows, and the one way to accept a
 * piece. The store decides when a figure is ready. Without one there is no purchase either.
 */
import { ITEM_IDS, isItemId, type ItemId } from '../game/ids';
import { MAX_OWNED, PIECES } from '../game/items';
import { addPiece } from '../save/apply';
import { CLOUD_SLOTS } from '../save/slot';
import type { SaveStore } from '../save/store';
import { withWallet } from '../save/wallet';
import type { ShopOffer, ShopView } from '../ui/types';
import type { SaveSession } from './saveSession';

type Source = Pick<SaveSession, 'active' | 'real' | 'revision'>;

export interface Shop {
  read(session: Source): ShopView;
  /**
   * Accepts one piece for this visit if everything the player confirmed still holds. `kept` runs once:
   * when the device holds the piece, or at once while this visit is not reaching the device. The storage
   * notice speaks for that case.
   */
  buy(session: Source, offer: ShopOffer, kept: () => void): boolean;
}

function ownedCounts(store: SaveStore): Record<ItemId, number> {
  const { owned } = withWallet(store.current());
  return Object.fromEntries(ITEM_IDS.map((id) => [id, owned[id]?.count ?? 0])) as Record<ItemId, number>;
}

export function createShop(): Shop {
  /** Counts visits on this page alone. It says nothing about a save or an account. */
  let visit = 0;
  let source: { store: SaveStore; revision: number; guest: string | null } | undefined;

  /** Another store, profile, sandbox or guest record is another visit, even with equal figures. */
  function currentVisit(session: Source): number {
    const store = session.active();
    const { real, revision } = session;
    // A guest has no key while its record is away. Compare it again once it returns.
    const guest = CLOUD_SLOTS.map((slot) => real.guestKey(slot)).find((key) => key !== null) ?? null;
    if (!source || source.store !== store || source.revision !== revision || (guest !== null && guest !== source.guest)) {
      visit += 1;
      source = { store, revision, guest };
    }
    return visit;
  }

  function read(session: Source): ShopView {
    const store = session.active();
    return { visit: currentVisit(session), balance: store.walletBalance(), owned: ownedCounts(store) };
  }

  return {
    read,
    buy(session, { visit: asked, id, price, owned }, kept) {
      if (!isItemId(id) || price !== PIECES[id].price || owned >= MAX_OWNED) return false;
      const now = read(session);
      if (asked !== now.visit || owned !== now.owned[id] || now.balance === null || price > now.balance) return false;
      const store = session.active();
      const at = Date.now();
      let told = false;
      const tell = () => {
        if (!told) kept();
        told = true;
      };
      store.update((save) => addPiece(save, id, price, at), tell);
      if (ownedCounts(store)[id] !== owned + 1) return false;
      // Ask for the write now, in case the page closes soon. A waiting retry keeps its own delay.
      if (store.unavailableReason.peek() || store.writeFailed.peek()) tell();
      else void store.flush();
      return true;
    },
  };
}
