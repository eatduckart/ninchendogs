/**
 * Arranging the room (G15): which piece is in hand, where it can go and what each step does. Play
 * carries on meanwhile, so the places offered follow the dogs and toys as they move, and each step is
 * checked again as it is made. The shell gives it the room and applies a change (game.ts).
 */
import type { ArrangeMarks } from '../engine/types';
import { ITEM_IDS, type ItemId } from '../game/ids';
import { CELL_M, isItemId, MAX_PLACED, PIECES, type Arrangement, type PieceCopy, type Placement } from '../game/items';
import type { Save } from '../save/types';
import { withWallet } from '../save/wallet';
import { clearNow, offers, standsAt, type Company, type Offer, type Reason } from '../scenes/home/arrangement';
import { boundsOf, type Bounds } from '../scenes/home/grid';
import type { HomeLayout } from '../scenes/home/layout';
import type { Vec2 } from '../sim/types';
import type { ArrangeStep, ArrangingView } from '../ui/types';

/** A tap this far from a place still means it. A square is only about 30 px wide on a phone. */
const SNAP_M = 1.25 * CELL_M;
/** Turned in the room, a piece stays about where it is. */
const NEARBY_M = 1.5 * CELL_M;

export interface Room {
  /** The authored plan that every arrangement starts from. */
  readonly base: HomeLayout;
  /** The plan in use, what is owned, and everyone in the room at this moment. */
  company(): Company & { readonly current: HomeLayout };
  /** Checks, keeps and shows the whole list. The reason when it waits, or null when it is done. */
  put(placed: Arrangement): Reason | 'notReady' | null;
}

export type Note = ArrangingView['note'];

interface Held extends PieceCopy {
  readonly turns: Placement['turns'];
}

const same = (a: PieceCopy, b: PieceCopy): boolean => a.piece === b.piece && a.copy === b.copy;
const samePlace = (a: Placement, b: Placement): boolean => a.cell.x === b.cell.x && a.cell.z === b.cell.z;
const middle = (b: Bounds): Vec2 => ({ x: (b.minX + b.maxX) / 2, z: (b.minZ + b.maxZ) / 2 });
const between = (a: Vec2, b: Vec2): number => Math.hypot(a.x - b.x, a.z - b.z);
const outside = (b: Bounds, p: Vec2): number =>
  Math.hypot(Math.max(b.minX - p.x, 0, p.x - b.maxX), Math.max(b.minZ - p.z, 0, p.z - b.maxZ));

/** The room as this save has it: the usual one until the player arranges it. */
export function savedRoom(save: Save): { readonly placed: Arrangement; readonly owned: NonNullable<Company['owned']> } {
  const { owned, placement } = withWallet(save);
  return { placed: placement?.placed ?? [], owned };
}

/** The way in is for a player with a piece of their own. The furniture that was here from the start is not one. */
export const ownsPiece = ({ owned }: Pick<ReturnType<typeof savedRoom>, 'owned'>): boolean => ITEM_IDS.some((id) => (owned[id]?.count ?? 0) > 0);

function answer(reason: Reason | 'notReady'): Note {
  if (reason === 'notReady' || reason === 'limit') return reason;
  return reason === 'in-use' || reason === 'toy' ? 'inUse' : reason === 'company' ? 'elsewhere' : 'noSpace';
}

export function createArranging(room: Room) {
  let open = false;
  let held: Held | null = null;
  /** Places that fit the room, whoever is in it, for the piece in hand. */
  let found: readonly Offer[] = [];
  /** Those nobody is standing on or lying by right now. */
  let clear: readonly Offer[] = [];
  let marked: Placement | null = null;
  let note: Note = null;
  let choices: { readonly layout: HomeLayout; readonly room: readonly PieceCopy[] } | null = null;

  const placedNow = (): Arrangement => room.company().current.placed ?? [];
  const spotOf = (ref: PieceCopy) => placedNow().find((p) => same(p, ref));
  const fits = (ref: Held): readonly Offer[] => {
    const { owned, radii, current } = room.company();
    return offers(room.base, { piece: ref.piece, copy: ref.copy, turns: ref.turns }, { owned, radii, current });
  };

  /** Someone is on it, or a toy is still on its way somewhere. */
  function inUse(ref: PieceCopy, company: ReturnType<Room['company']>): boolean {
    if (Object.values(company.toys ?? {}).some((toy) => toy?.inFlight)) return true;
    const without = placedNow().filter((p) => !same(p, ref));
    return clearNow(room.base, { placed: without, layout: company.current }, company) !== null;
  }

  /** Follows the dogs and toys. Keeps the marked place while it is still offered, else the nearest to it. */
  function refresh(): void {
    const company = room.company();
    if (note === 'inUse' && held && spotOf(held) && !inUse(held, company)) note = null;
    clear = found.filter((offer) => clearNow(room.base, offer, company) === null);
    const was = marked ?? (held && spotOf(held)) ?? null;
    if (marked && clear.some(({ at }) => samePlace(at, marked!) && at.turns === marked!.turns)) return;
    marked = was ? nearest(middle(boundsOf(room.base, was)))?.at ?? null : clear[0]?.at ?? null;
  }

  function nearest(at: Vec2, within = Infinity): Offer | null {
    let best: Offer | null = null, bestD = Infinity;
    for (const offer of clear) {
      const b = boundsOf(room.base, offer.at);
      if (outside(b, at) > within) continue;
      const d = between(middle(b), at);
      if (d < bestD) { best = offer; bestD = d; }
    }
    return best;
  }

  function hold(next: Held | null, said: Note = null): void {
    held = next;
    marked = null;
    note = said;
    found = next ? fits(next) : [];
    refresh();
  }

  function put(placed: Arrangement): boolean {
    const reason = room.put(placed);
    if (reason) note = answer(reason);
    return reason === null;
  }

  function setDown(offer: Offer): void {
    if (!held || !put(offer.placed)) return;
    hold({ ...held, turns: offer.at.turns }, 'placed');
  }

  function bringOut(item: ItemId): void {
    const placed = placedNow(), count = room.company().owned?.[item]?.count ?? 0;
    if (placed.length >= MAX_PLACED) return hold(null, 'limit');
    for (let copy = 1; copy <= count; copy++) {
      if (placed.some((p) => same(p, { piece: item, copy }))) continue;
      const ways = ([0, 1, 2, 3] as const).map((turns): Held => ({ piece: item, copy, turns }));
      return hold(ways.find((way) => fits(way).length > 0) ?? ways[0]!);
    }
  }

  /** The next way round that has a place, near where the piece stands if it is in the room. */
  function turn(): void {
    if (!held) return;
    const from = held, standing = spotOf(from), here = standing && middle(boundsOf(room.base, standing));
    let other: Held | null = null;
    for (let i = 1; i < 4; i++) {
      const next: Held = { ...from, turns: ((from.turns + i) % 4) as Placement['turns'] };
      found = fits(next);
      if (found.length === 0) continue;
      refresh();
      const at = here && nearest(here, 0);
      if (at && between(middle(boundsOf(room.base, at.at)), here) <= NEARBY_M) {
        if (put(at.placed)) hold(next, 'turned');
        else hold(from, note);
        return;
      }
      other ??= next;
    }
    if (other) hold(other, 'turned');
    else hold(from, 'noSpace');
  }

  function putAway(): void {
    const ref = held;
    if (!ref || !isItemId(ref.piece)) return;
    if (spotOf(ref) && !put(placedNow().filter((p) => !same(p, ref)))) return;
    hold(null, 'stored');
  }

  function mark(by: 1 | -1): void {
    if (clear.length === 0) return;
    const at = clear.findIndex(({ at: p }) => marked !== null && samePlace(p, marked));
    marked = clear[(at + by + clear.length) % clear.length]!.at;
    note = null;
  }

  /** Bought pieces, then any original that has somewhere else to stand today. */
  function toChoose(): readonly PieceCopy[] {
    const { current } = room.company();
    if (choices?.layout === current) return choices.room;
    const placed = placedNow();
    const bought = ITEM_IDS.flatMap((item) => placed.filter((p) => p.piece === item));
    const originals = (Object.keys(PIECES) as Placement['piece'][]).filter((piece) => !isItemId(piece) && !PIECES[piece].fixed
      && ([0, 1] as const).some((turns) => fits({ piece, copy: 1, turns }).length > 0)).map((piece) => ({ piece, copy: 1 }));
    choices = { layout: current, room: [...bought, ...originals].map(({ piece, copy }) => ({ piece, copy })) };
    return choices.room;
  }

  function pick({ piece, copy }: PieceCopy): void {
    hold({ piece, copy, turns: spotOf({ piece, copy })?.turns ?? 0 });
  }

  function close(): void {
    open = false;
    choices = null;
    hold(null);
  }

  return {
    get open() { return open; },
    close,
    refresh,
    step(step: ArrangeStep): void {
      if (step.kind === 'open') {
        open = true;
        hold(null);
        if (step.bring) bringOut(step.bring);
        return;
      }
      if (!open) return;
      switch (step.kind) {
        case 'bring-out': return bringOut(step.item);
        case 'pick': return pick(step);
        case 'mark': return mark(step.by);
        case 'place': {
          refresh();
          const at = clear.find((offer) => marked !== null && samePlace(offer.at, marked));
          if (at) setDown(at);
          return;
        }
        case 'turn': return turn();
        case 'put-away': return putAway();
        case 'let-be': return hold(null);
        case 'done': return close();
      }
    },
    /** A tap on the room. A piece with some height comes first, then a place, then a rug or mat lying flat. */
    tap({ piece, at }: { readonly piece: PieceCopy | null; readonly at: Vec2 | null }): void {
      if (!open) return;
      refresh();
      const other = piece && !(held && same(piece, held)) ? piece : null;
      if (other && PIECES[other.piece].blocksWalking) return pick(other);
      const place = held && at ? nearest(at, 0) ?? nearest(at, SNAP_M) : null;
      if (place) return setDown(place);
      if (other) return pick(other);
      if (held && !piece && clear.length > 0) note = 'elsewhere';
    },
    view(): ArrangingView | null {
      if (!open) return null;
      const { owned, current } = room.company();
      const placed = placedNow(), at = held && spotOf(held);
      const index = clear.findIndex((offer) => marked !== null && samePlace(offer.at, marked));
      const waits = held && clear.length === 0
        ? found.length === 0 ? 'noSpace' : clearNow(room.base, found[0]!, room.company()) === 'in-use' ? 'inUse' : 'elsewhere'
        : null;
      return {
        stored: ITEM_IDS.flatMap((item) => {
          const count = (owned?.[item]?.count ?? 0) - placed.filter((p) => p.piece === item).length;
          return count > 0 ? [{ item, count }] : [];
        }),
        room: toChoose(),
        held: held && {
          piece: held.piece, copy: held.copy, inRoom: standsAt(current, held) !== null,
          canPutAway: !!at && isItemId(held.piece), place: index < 0 ? null : { number: index + 1, of: clear.length },
        },
        // What was just done is said first. A piece with nowhere to go says so once that is read.
        note: note ?? waits,
      };
    },
    marks(): ArrangeMarks | null {
      if (!open) return null;
      return {
        places: clear.map(({ at }) => at), marked,
        held: held && standsAt(room.company().current, held) ? { piece: held.piece, copy: held.copy } : null,
      };
    },
  };
}
