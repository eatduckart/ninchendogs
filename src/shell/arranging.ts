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
import { arrange, clearNow, offers, standsAt, type Company, type Offer, type Reason } from '../scenes/home/arrangement';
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
  return reason === 'in-use' ? 'inUse' : reason === 'company' || reason === 'toy' ? 'elsewhere' : 'noSpace';
}

export function createArranging(room: Room) {
  let open = false;
  let held: Held | null = null;
  /** Places that fit the room, whoever is in it, for the piece in hand. */
  let found: readonly Offer[] = [];
  /** Those nobody is standing on or lying by right now. */
  let clear: readonly Offer[] = [];
  /** The place the step buttons are on. A piece that stands in the room has none until the player steps to one. */
  let marked: Placement | null = null;
  let note: Note = null;
  /** The lists the last step asked for while someone or something was in the way. */
  let refused: readonly Arrangement[] = [];
  let choices: { readonly layout: HomeLayout; readonly room: readonly PieceCopy[] } | null = null;

  const placedNow = (): Arrangement => room.company().current.placed ?? [];
  const spotOf = (ref: PieceCopy) => placedNow().find((p) => same(p, ref));
  const fits = (ref: Held): readonly Offer[] => {
    const { owned, radii, current } = room.company();
    return offers(room.base, { piece: ref.piece, copy: ref.copy, turns: ref.turns }, { owned, radii, current });
  };

  /** What is said, and the lists it is about. The line changes with its cause and goes with it (refresh). */
  function say(next: Note, about: readonly Arrangement[] = []): void {
    note = next;
    refused = about;
  }

  /** Why this list waits at this moment, or null when it could be made now. */
  function waits(placed: Arrangement, company: ReturnType<Room['company']>): Reason | null {
    if (Object.values(company.toys ?? {}).some((toy) => toy?.inFlight)) return 'in-use';
    const check = arrange(room.base, placed, company);
    return check.ok ? null : check.reason;
  }

  const isMarked = ({ at }: Offer): boolean => marked !== null && samePlace(at, marked) && at.turns === marked.turns;

  /** Follows the dogs and toys. Keeps the marked place while it is still offered, else the nearest to it. */
  function refresh(): void {
    const company = room.company();
    if (refused.length > 0) {
      const reasons = refused.map((placed) => waits(placed, company)), [first] = reasons;
      if (!first || reasons.includes(null)) say(null);
      else note = answer(first);
    }
    clear = found.filter((offer) => clearNow(room.base, offer, company) === null);
    if (marked) marked = (clear.find(isMarked) ?? nearest(middle(boundsOf(room.base, marked))))?.at ?? null;
    else if (held && !standsAt(company.current, held)) marked = clear[0]?.at ?? null;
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
    say(said);
    found = next ? fits(next) : [];
    refresh();
  }

  function put(placed: Arrangement): boolean {
    const reason = room.put(placed);
    if (reason) say(answer(reason), reason === 'notReady' ? [] : [placed]);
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

  /**
   * The next way round that has a place. In the room a piece turns about where it stands, or stays as it
   * is and says why. From storage it turns in hand, with the marked square kept.
   */
  function turn(): void {
    if (!held) return;
    const from = held, company = room.company(), stands = standsAt(company.current, from);
    const ways = [1, 2, 3].map((i): Held => ({ ...from, turns: ((from.turns + i) % 4) as Placement['turns'] }));
    if (!stands) {
      const next = ways.find((way) => fits(way).length > 0), was = marked;
      if (!next) return say('noSpace');
      hold(next, 'turned');
      if (was) marked = nearest(middle(boundsOf(room.base, was)))?.at ?? null;
      return;
    }
    const here = middle(stands), from0 = (offer: Offer) => between(middle(boundsOf(room.base, offer.at)), here);
    let why: Note = null;
    const about: Arrangement[] = [];
    for (const next of ways) {
      const near = fits(next).filter((offer) => outside(boundsOf(room.base, offer.at), here) === 0 && from0(offer) <= NEARBY_M)
        .sort((a, b) => from0(a) - from0(b));
      for (const offer of near) {
        const reason = clearNow(room.base, offer, company) ?? room.put(offer.placed);
        if (reason === null) return hold(next, 'turned');
        why ??= answer(reason);
        about.push(offer.placed);
      }
    }
    say(why ?? 'noSpace', why === 'notReady' ? [] : about);
  }

  function putAway(): void {
    const ref = held;
    if (!ref || !isItemId(ref.piece)) return;
    if (spotOf(ref) && !put(placedNow().filter((p) => !same(p, ref)))) return;
    hold(null, 'stored');
  }

  /** The first step goes to the place nearest the piece, whichever way it is taken. */
  function mark(by: 1 | -1): void {
    say(null);
    const at = clear.findIndex(isMarked), stands = held && standsAt(room.company().current, held);
    marked = (at < 0 && stands ? nearest(middle(stands)) : clear[(Math.max(at, 0) + (at < 0 ? 0 : by) + clear.length) % clear.length])?.at ?? null;
  }

  /** Sets the piece at the marked place. If that was taken a moment ago it stays in hand, and the nearest other is marked. */
  function place(): void {
    if (!marked) return;
    const was = marked;
    refresh();
    const offer = clear.find(isMarked);
    if (offer && samePlace(offer.at, was)) return setDown(offer);
    say('elsewhere', found.filter(({ at }) => samePlace(at, was)).map(({ placed }) => placed));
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
    // Most homes never open it, and closing then leaves everything alone.
    if (!open) return;
    open = false;
    choices = null;
    hold(null);
  }

  return {
    get open() { return open; },
    close,
    refresh,
    /** The room was changed from elsewhere. The piece in hand stays in hand, wherever it now is. */
    follow(): void {
      if (open && held) hold({ ...held, turns: spotOf(held)?.turns ?? held.turns });
    },
    step(step: ArrangeStep): void {
      if (step.kind === 'open') {
        if (!open) hold(null);
        open = true;
        if (step.bring) bringOut(step.bring);
        return;
      }
      if (!open) return;
      switch (step.kind) {
        case 'bring-out': return bringOut(step.item);
        case 'pick': return pick(step);
        case 'mark': return mark(step.by);
        case 'place': return place();
        case 'turn': return turn();
        case 'put-away': return putAway();
        case 'let-be': return hold(null);
        case 'done': return close();
      }
    },
    /**
     * A tap on the room. A piece with some height comes first, then a place, then a rug or mat lying flat.
     * The piece in hand stays where it is for a tap on it, or nearer to it than to any square. With a piece
     * in hand the furniture that was always here counts as floor, unless it has somewhere else to stand.
     */
    tap({ piece, at }: { readonly piece: PieceCopy | null; readonly at: Vec2 | null }): void {
      if (!open) return;
      refresh();
      if (held && piece && same(piece, held)) return;
      const other = piece && (!held || isItemId(piece.piece) || toChoose().some((ref) => same(ref, piece))) ? piece : null;
      if (other && PIECES[other.piece].blocksWalking) return pick(other);
      if (held && at) {
        const stands = standsAt(room.company().current, held), beside = stands ? outside(stands, at) : Infinity;
        if (beside === 0) return;
        const under = nearest(at, 0);
        if (under) return setDown(under);
        // A mat right under the finger was meant before a square next to it.
        if (other && isItemId(other.piece)) return pick(other);
        const near = nearest(at, SNAP_M);
        if (near && outside(boundsOf(room.base, near.at), at) < beside) return setDown(near);
        if (beside <= SNAP_M) return;
      }
      if (other) return pick(other);
      if (!held) return;
      // With nothing offered, the reason for that is the answer. A place taken for the moment is waited for.
      const meant = at ? found.filter((offer) => outside(boundsOf(room.base, offer.at), at) <= SNAP_M) : [];
      if (clear.length > 0) say('elsewhere', meant.map(({ placed }) => placed));
      else say(null);
    },
    view(): ArrangingView | null {
      if (!open) return null;
      const { owned, current } = room.company();
      const placed = placedNow(), at = held && spotOf(held);
      const index = clear.findIndex(isMarked);
      const nowhere = held && clear.length === 0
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
        // One that cannot stay as asked may still go to a place on the floor.
        note: note === 'noSpace' && clear.length > 0 ? 'elsewhere' : note ?? nowhere,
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
