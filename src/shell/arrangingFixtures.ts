/** A room to arrange, for tests: the real rules and floor plan, with the dogs and toys set by hand. */
import type { ItemId } from '../game/ids';
import type { Arrangement, Placement } from '../game/items';
import { arrange, type Company, type Reason } from '../scenes/home/arrangement';
import { HOME, type HomeLayout } from '../scenes/home/layout';
import { createArranging } from './arranging';

export const piece = (id: Placement['piece'], x: number, z: number, turns: Placement['turns'] = 0, copy = 1): Placement => ({ piece: id, copy, cell: { x, z }, turns });

export function room(owned: Partial<Record<ItemId, number>>, placed: Arrangement = [], radii = [0.22, 0.207]) {
  const has = Object.fromEntries(Object.entries(owned).map(([id, count]) => [id, { count }]));
  const live: { dogs: NonNullable<Company['dogs']>; toys: NonNullable<Company['toys']>; layout: HomeLayout; says: Reason | 'notReady' | null; puts: Arrangement[] } =
    { dogs: [], toys: {}, layout: HOME, says: null, puts: [] };
  const company = () => ({ owned: has, radii, current: live.layout, dogs: live.dogs, toys: live.toys });
  const put = (list: Arrangement) => {
    if (live.says) return live.says;
    // As the shell answers: only for a moment.
    if (Object.values(live.toys).some((toy) => toy?.inFlight)) return 'in-use';
    const check = arrange(HOME, list, company());
    if (!check.ok) return check.reason;
    live.puts.push(list);
    live.layout = check.layout;
    return null;
  };
  const start = placed.length > 0 ? put(placed) : null;
  if (start) throw new Error('This room does not fit: ' + start);
  live.puts.length = 0;
  const arranging = createArranging({ base: HOME, company, put });
  return { live, arranging, view: () => arranging.view()!, inRoom: () => live.layout.placed ?? [] };
}
