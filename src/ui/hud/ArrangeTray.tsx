/**
 * Arranging the room (G15): the tray that takes the place of Care while it lasts. Without a piece in
 * hand it lists what is in storage and in the room. With one, it offers the places on the floor one
 * after another, Turn and Put away. A tap on a piece or a square in the room does the same (the shell
 * reads those), so every step has a button and a touch.
 *
 * Both halves take the same height, so the room does not shift under a finger as a piece is chosen.
 */
import { ChevronLeft, ChevronRight } from 'lucide-preact';
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import type { PieceCopy, PieceId } from '../../game/items';
import { en } from '../../strings/en';
import { useUi } from '../context';
import { ARRANGE_ICONS } from '../icons';
import type { ArrangeStep, ArrangingView } from '../types';

const s = en.arrange;
const lineOf = ({ held, note }: ArrangingView): string => (note ? s[note] : held ? s.tapSquare : s.choose);
const nameOf = (piece: PieceId): string => (piece in en.items ? en.items[piece as keyof typeof en.items] : s.originals[piece as keyof typeof s.originals]);

export function ArrangeTray({ view }: { readonly view: ArrangingView }) {
  const { actions, announce, hud } = useUi();
  const { held, stored, room } = view;
  /** Two of the same piece in the room, or in the room and in hand, need telling apart. */
  const called = ({ piece, copy }: PieceCopy): string =>
    (room.some((other) => other.piece === piece && other.copy !== copy) ? s.copyOf(nameOf(piece), copy) : nameOf(piece));
  const tray = useRef<HTMLDivElement>(null), done = useRef<HTMLButtonElement>(null);
  const choice = held ? `${held.piece}:${held.copy}` : '';
  const line = lineOf(view);
  const place = held?.place ?? null;

  // One place alone has no next, and with none offered there is nowhere to step to. The answer to the last step
  // never decides this. A piece from storage has a place marked whenever one is offered, and an original that is
  // not listed has nowhere else to stand. Any other piece in the room has none marked until a step asks: that
  // step marks the nearest, or says why there is none.
  const nowhere = !!held && !place && (!held.inRoom || !room.some(({ piece, copy }) => piece === held.piece && copy === held.copy));
  const still = place?.of === 1 || nowhere ? 'true' : undefined;

  // The first button of each half that answers takes focus as it appears, so the keys carry on from there.
  useLayoutEffect(() => {
    const start = !held ? '.nd-arrange-pieces button' : place ? '.nd-arrange-place' : nowhere ? '.nd-arrange-back' : '.nd-arrange-next';
    const first = tray.current?.querySelector<HTMLElement>(start) ?? done.current;
    first?.focus({ preventScroll: true });
  }, [choice]);
  const said = held ? `${called(held)}. ${line}` : line;
  useEffect(() => announce(said), [choice, line]);
  /** The same answer to a second press is read out again. The same one to a tap in the room stays quiet: the piece shows it. */
  const act = (step: ArrangeStep) => {
    actions.arrange(step);
    const now = hud.peek().arranging;
    if (now?.note && now.note === view.note && now.held?.piece === held?.piece && now.held?.copy === held?.copy) announce(said);
  };
  // Places come and go as the dogs move. Only a step the player took is read out.
  const stepped = useRef(false);
  useEffect(() => {
    if (stepped.current && place) announce(s.placeOf(place.number, place.of));
    stepped.current = false;
  }, [place?.number]);

  const mark = (by: 1 | -1) => {
    if (still) return;
    act({ kind: 'mark', by });
    // One that marks nothing has said why. The next place to come up is not its answer.
    stepped.current = hud.peek().arranging?.held?.place?.number !== place?.number;
  };

  return (
    <div
      ref={tray}
      class="nd-care-drawer nd-arrange"
      role="group"
      aria-label={s.title}
      data-testid="arrange-tray"
      onKeyDown={(event) => {
        // A key held down is one press, also when the hold began before the tray came up.
        if (event.repeat && ['Enter', ' ', 'Escape'].includes(event.key)) return event.preventDefault();
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        act({ kind: held ? 'let-be' : 'done' });
      }}
    >
      <div class="nd-arrange-top">
        <p>
          <span class="nd-arrange-name">{held ? called(held) : s.title}</span>
          <span class="nd-arrange-line" data-testid="arrange-line">{line}</span>
        </p>
        <button ref={done} type="button" class="nd-button" data-testid="arrange-done" onClick={() => act({ kind: 'done' })}>
          {s.done}
        </button>
      </div>
      {held ? (
        <div class="nd-arrange-body" key="held">
          <div class="nd-arrange-row">
            <button type="button" class="nd-care" data-testid="arrange-previous" aria-disabled={still} onClick={() => mark(-1)}>
              <ChevronLeft aria-hidden="true" /><span>{s.previous}</span>
            </button>
            <button
              type="button" class="nd-care nd-arrange-place" data-testid="arrange-place" aria-disabled={place ? undefined : 'true'}
              onClick={() => { if (place) act({ kind: 'place' }); }}
            >
              <span>{s.place}</span>
            </button>
            <button type="button" class="nd-care nd-arrange-next" data-testid="arrange-next" aria-disabled={still} onClick={() => mark(1)}>
              <span>{s.next}</span><ChevronRight aria-hidden="true" />
            </button>
          </div>
          <div class="nd-arrange-row">
            <button type="button" class="nd-care nd-arrange-back" data-testid="arrange-back" onClick={() => act({ kind: 'let-be' })}>
              <ARRANGE_ICONS.back aria-hidden="true" /><span>{en.care.back}</span>
            </button>
            <button type="button" class="nd-care" data-testid="arrange-turn" onClick={() => act({ kind: 'turn' })}>
              <ARRANGE_ICONS.turn aria-hidden="true" /><span>{s.turn}</span>
            </button>
            {held.canPutAway && (
              <button type="button" class="nd-care" data-testid="arrange-put-away" onClick={() => act({ kind: 'put-away' })}>
                <ARRANGE_ICONS.putAway aria-hidden="true" /><span>{s.putAway}</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        <ul class="nd-arrange-body nd-arrange-pieces" key="pieces">
          {stored.map(({ item, count }) => (
            <li key={item}>
              <button type="button" class="nd-care" data-testid={`arrange-bring-${item}`} onClick={() => act({ kind: 'bring-out', item })}>
                <span>{nameOf(item)}</span>{' '}
                <span class="nd-picker-note">{count > 1 ? s.bringOutOne(count) : s.bringOut}</span>
              </button>
            </li>
          ))}
          {room.map(({ piece, copy }) => (
            <li key={`${piece}:${copy}`}>
              <button type="button" class="nd-care" data-testid={`arrange-pick-${piece}-${copy}`} onClick={() => act({ kind: 'pick', piece, copy })}>
                <span>{called({ piece, copy })}</span>{' '}
                <span class="nd-picker-note">{s.inRoom}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
