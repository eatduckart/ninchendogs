// @vitest-environment happy-dom
/**
 * Every answer in every state, through the real tray. The rules, the step and the refresh are the game's own,
 * so what is offered on the floor decides which buttons are on, and the line says what is true of it.
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { ItemId } from '../game/ids';
import type { Arrangement } from '../game/items';
import type { ToyState } from '../sim/types';
import { en } from '../strings/en';
import { byTestId, dogChip, mountApp, readyHud, settle } from '../ui/test-harness';
import type { ArrangeStep, ArrangingView } from '../ui/types';
import { piece, room } from './arrangingFixtures';

type Room = ReturnType<typeof room>;
const s = en.arrange;
const lying = (x: number, z: number): ToyState => ({ pos: { x, z }, heldBy: null, inFlight: null });
const flying = (): ToyState => ({ ...lying(0, 0), inFlight: { from: { x: 0, z: 0 }, to: { x: 0, z: 0 }, startedAt: 0, duration: 1, height: 0, arc: 0 } });
const RUG = { piece: { piece: 'rug', copy: 1 }, at: { x: 0, z: -0.6 } } as const;
const open: ArrangeStep = { kind: 'open' };
const pick = (id: Parameters<typeof piece>[0]): ArrangeStep => ({ kind: 'pick', piece: id, copy: 1 });
const next: ArrangeStep = { kind: 'mark', by: 1 };

let app: ReturnType<typeof mountApp> | null = null;
afterEach(() => {
  app?.unmount();
  app = null;
});

/** The tray over a room, as the shell drives it: a step or a tap, then a refresh. */
function tray(r: Room) {
  const m = (app = mountApp({ hud: readyHud([dogChip('a', 'Nova'), dogChip('b', 'Juniper')], { canArrange: true }) }));
  const show = () => {
    r.arranging.refresh();
    m.hud.value = { ...m.hud.value, arranging: r.arranging.view() };
  };
  m.actions.arrange.mockImplementation((step) => { r.arranging.step(step); show(); });
  const button = (id: string) => byTestId(m.host, `arrange-${id}`);
  return {
    show: () => settle(show),
    press: (id: string) => settle(() => button(id).click()),
    on: (id: string) => button(id).getAttribute('aria-disabled') !== 'true',
    line: () => byTestId(m.host, 'arrange-line').textContent,
    live: () => m.host.querySelector(':scope > .nd-sr-only[role="status"]')!.textContent,
    calls: () => m.actions.arrange.mock.calls.length,
  };
}

const box = piece('linen-box', 4, 3), left = piece('striped-runner', -4, 3), right = piece('low-shelf', 3, 3), runner = piece('striped-runner', 3, 3);
const OUT = (item: ItemId): ArrangeStep => ({ kind: 'open', bring: item });

interface Row {
  readonly name: string;
  readonly owned: Partial<Record<ItemId, number>>;
  readonly placed?: Arrangement;
  readonly radii?: number[];
  readonly steps: readonly ArrangeStep[];
  /** What happens next, before the player looks at the tray. */
  readonly then?: (r: Room) => void;
  readonly note: ArrangingView['note'];
  /** The number of places on the floor, and whether one of them is marked. */
  readonly offered: number;
  readonly marked: boolean;
  /** Previous and Next. Place here is on exactly while a place is marked. */
  readonly step: 'on' | 'off';
}

const ROWS: readonly Row[] = [
  // From storage: a place is marked as long as one is offered.
  { name: 'from storage', owned: { 'linen-box': 1 }, steps: [OUT('linen-box')], note: null, offered: 4, marked: true, step: 'on' },
  { name: 'from storage, one place left', owned: { 'striped-runner': 1, 'low-shelf': 1 }, placed: [left], steps: [OUT('low-shelf')], note: null, offered: 1, marked: true, step: 'off' },
  { name: 'from storage, a full room', owned: { 'striped-runner': 1, 'low-shelf': 1, 'linen-box': 1 }, placed: [left, right], steps: [OUT('linen-box')], note: 'noSpace', offered: 0, marked: false, step: 'off' },
  { name: 'from storage, dogs in every place', owned: { 'linen-box': 1 }, steps: [OUT('linen-box')], then: (r) => { r.live.dogs = [1.05, -1.05].map((x) => ({ pos: { x, z: 0.8 }, radius: 0.2 })); }, note: 'elsewhere', offered: 0, marked: false, step: 'off' },
  { name: 'from storage, a tap away from every square', owned: { 'linen-box': 1 }, steps: [OUT('linen-box')], then: (r) => r.arranging.tap(RUG), note: 'elsewhere', offered: 4, marked: true, step: 'on' },
  { name: 'from storage, the same tap with nothing offered', owned: { 'striped-runner': 1, 'low-shelf': 1, 'linen-box': 1 }, placed: [left, right], steps: [OUT('linen-box')], then: (r) => r.arranging.tap(RUG), note: 'noSpace', offered: 0, marked: false, step: 'off' },
  { name: 'from storage, the marked square just taken', owned: { 'linen-box': 1 }, steps: [OUT('linen-box')], then: (r) => { r.live.toys = { ball: lying(-1.2, 0.8) }; r.arranging.step({ kind: 'place' }); }, note: 'elsewhere', offered: 2, marked: true, step: 'on' },
  { name: 'from storage, set down while a toy flies', owned: { 'linen-box': 1 }, steps: [OUT('linen-box')], then: (r) => { r.live.toys = { ball: flying() }; r.arranging.step({ kind: 'place' }); }, note: 'inUse', offered: 4, marked: true, step: 'on' },
  { name: 'from storage, turned in hand', owned: { 'low-shelf': 1 }, steps: [OUT('low-shelf'), { kind: 'turn' }], note: 'turned', offered: 2, marked: true, step: 'on' },
  { name: 'from storage, the record held', owned: { 'linen-box': 1 }, steps: [OUT('linen-box')], then: (r) => { r.live.says = 'notReady'; r.arranging.step({ kind: 'place' }); }, note: 'notReady', offered: 4, marked: true, step: 'on' },
  // In the room: none is marked until the player steps to one, so both steps stay on.
  { name: 'just set down', owned: { 'linen-box': 1 }, steps: [OUT('linen-box'), { kind: 'place' }], note: 'placed', offered: 3, marked: false, step: 'on' },
  { name: 'just set down, nowhere else to go', owned: { 'striped-runner': 1, 'low-shelf': 1 }, placed: [left], steps: [OUT('low-shelf'), { kind: 'place' }], note: 'placed', offered: 0, marked: false, step: 'on' },
  { name: 'chosen in the room', owned: { 'linen-box': 1 }, placed: [box], steps: [open, pick('linen-box')], note: null, offered: 3, marked: false, step: 'on' },
  { name: 'in the room, stepped to a place', owned: { 'linen-box': 1 }, placed: [box], steps: [open, pick('linen-box'), next], note: null, offered: 3, marked: true, step: 'on' },
  { name: 'in the room, stepped to the only place', owned: { 'striped-runner': 1 }, placed: [runner], steps: [open, pick('striped-runner'), next], note: null, offered: 1, marked: true, step: 'off' },
  { name: 'in the room, a tap on the open rug after the set-down', owned: { 'linen-box': 1 }, steps: [OUT('linen-box'), { kind: 'place' }], then: (r) => r.arranging.tap(RUG), note: 'elsewhere', offered: 3, marked: false, step: 'on' },
  { name: 'in the room, the same tap with nowhere else to go', owned: { 'striped-runner': 1, 'low-shelf': 1 }, placed: [left], steps: [OUT('low-shelf'), { kind: 'place' }], then: (r) => r.arranging.tap(RUG), note: 'noSpace', offered: 0, marked: false, step: 'on' },
  { name: 'in the room, a dog on it', owned: { 'striped-runner': 1 }, placed: [runner], steps: [open, pick('striped-runner')], then: (r) => { r.live.dogs = [{ pos: { x: 1.05, z: 0.8 }, radius: 0.2 }]; }, note: 'inUse', offered: 0, marked: false, step: 'on' },
  { name: 'in the room, put away while a toy flies', owned: { 'linen-box': 1 }, placed: [box], steps: [open, pick('linen-box')], then: (r) => { r.live.toys = { ball: flying() }; r.arranging.step({ kind: 'put-away' }); }, note: 'inUse', offered: 3, marked: false, step: 'on' },
  { name: 'in the room, turned with a toy on it', owned: { 'striped-runner': 1 }, placed: [runner], steps: [open, pick('striped-runner')], then: (r) => { r.live.toys = { ball: lying(1.05, 0.8) }; r.arranging.step({ kind: 'turn' }); }, note: 'elsewhere', offered: 0, marked: false, step: 'on' },
  { name: 'in the room, turned round', owned: { 'low-shelf': 1 }, placed: [right], steps: [open, pick('low-shelf'), { kind: 'turn' }], note: 'turned', offered: 1, marked: false, step: 'on' },
  { name: 'in the room, the record held', owned: { 'linen-box': 1 }, placed: [box], steps: [open, pick('linen-box')], then: (r) => { r.live.says = 'notReady'; r.arranging.step({ kind: 'put-away' }); }, note: 'notReady', offered: 3, marked: false, step: 'on' },
  // The furniture that was always here.
  { name: 'the rug, with nowhere to go', owned: { 'linen-box': 1 }, steps: [open], then: (r) => r.arranging.tap(RUG), note: 'noSpace', offered: 0, marked: false, step: 'off' },
  { name: 'a bed with somewhere to go', owned: { 'linen-box': 1 }, radii: [0.22], steps: [open, pick('bed-2')], note: null, offered: 2, marked: false, step: 'on' },
  { name: 'a bed with somewhere to go, a tap on the open rug', owned: { 'linen-box': 1 }, radii: [0.22], steps: [open, pick('bed-2')], then: (r) => r.arranging.tap({ ...RUG, at: { x: -0.6, z: -0.3 } }), note: 'elsewhere', offered: 2, marked: false, step: 'on' },
  { name: 'a bed turned round', owned: { 'linen-box': 1 }, radii: [0.22], steps: [open, pick('bed-2'), { kind: 'turn' }], note: 'turned', offered: 1, marked: false, step: 'on' },
];

describe('every answer in every state', () => {
  it.each(ROWS)('$name', async ({ owned, placed, radii, steps, then, note, offered, marked, step }) => {
    const r = room(owned, placed, radii);
    for (const one of steps) r.arranging.step(one);
    r.arranging.refresh();
    then?.(r);
    const t = tray(r);
    await t.show();
    const { places, marked: at } = r.arranging.marks()!;
    expect({ note: r.view().note, offered: places.length, marked: at !== null }).toEqual({ note, offered, marked });
    expect({ previous: t.on('previous'), next: t.on('next'), place: t.on('place') }).toEqual({ previous: step === 'on', next: step === 'on', place: marked });
    const line = note ? s[note] : s.tapSquare;
    expect(t.line()).toBe(line);
    expect(t.live()).toMatch(new RegExp(`\\. ${line.replace(/[.?]/g, '\\$&')}$`));

    // Next does what the button promises: a mark on the floor, or the reason there is none, read out each time.
    const before = t.calls();
    await t.press('next');
    if (step === 'off') return expect(t.calls()).toBe(before);
    const after = r.arranging.marks()!;
    if (offered > 0) {
      expect(after.marked).not.toBeNull();
      expect(after.marked).not.toEqual(at);
      expect(t.on('place')).toBe(true);
      expect(t.live()).toContain(s.placeOf(r.view().held!.place!.number, offered));
    } else {
      expect(['noSpace', 'inUse', 'elsewhere']).toContain(r.view().note);
      expect(t.live()).toContain(t.line());
    }
  });

  it('names no step while a piece is being chosen', async () => {
    for (const [steps, line] of [[[open], s.choose], [[open, pick('linen-box'), { kind: 'put-away' }], s.stored]] as const) {
      const r = room({ 'linen-box': 1 }, [box]);
      for (const one of steps) r.arranging.step(one);
      const t = tray(r);
      await t.show();
      expect([t.line(), t.live()]).toEqual([line, line]);
      expect(document.querySelector('[data-testid="arrange-next"]')).toBeNull();
      app!.unmount();
    }
    app = null;
  });
});
