import { switchesFor } from './robot';

/** The room alone in each size, then each size together with the other release choices. */
export const ROOM_CASES = [
  { name: 'home.room=today', room: 'today', halfWidth: 1.7 },
  { name: 'home.room=wider', room: 'wider', halfWidth: 2 },
  { name: 'all', room: 'wider', halfWidth: 2 },
  { name: 'all+home.room=today', room: 'today', halfWidth: 1.7 },
] as const;

export type RoomCase = (typeof ROOM_CASES)[number];

/** Both sizes are named, so they stay as they are if the default changes. Each name plays again as ROBOT_SWITCHES. */
export const roomSwitches = ({ name }: RoomCase, seed: number): ReturnType<typeof switchesFor> => switchesFor(name, seed);
