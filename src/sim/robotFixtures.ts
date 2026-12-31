import { SINGLES, switchesFor } from './robot';

/** The room alone in each size, then each size together with the other release choices. */
export const ROOM_CASES = [
  { name: 'home.room=today', room: 'today', halfWidth: 1.7 },
  { name: 'home.room=wider', room: 'wider', halfWidth: 2 },
  { name: 'all', room: 'wider', halfWidth: 2 },
  { name: 'all, home.room=today', room: 'today', halfWidth: 1.7 },
] as const;

export type RoomCase = (typeof ROOM_CASES)[number];

export function roomSwitches({ name, room }: RoomCase, seed: number): ReturnType<typeof switchesFor> {
  if (name === 'all' || SINGLES.includes(name)) return switchesFor(name, seed);
  // The usual option and any decided choice are absent from the open choices.
  // Keep both sizes explicit in the tests, even if the default changes.
  const { values } = switchesFor(name.startsWith('all') ? 'all' : 'today', seed);
  return { name, values: { ...values, 'home.room': room } };
}
