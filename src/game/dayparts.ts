/** Local time used by presentation only. The simulation does not read the device clock. */
export const LOCAL_DAYPARTS = ['morning', 'midday', 'evening', 'night'] as const;
export type LocalDaypart = (typeof LOCAL_DAYPARTS)[number];
export const DAYPART_STARTS: Readonly<Record<LocalDaypart, number>> = { morning: 5, midday: 11, evening: 17, night: 21 };

export function localDaypartAt(date: Date): LocalDaypart {
  const hour = date.getHours();
  if (hour >= DAYPART_STARTS.night || hour < DAYPART_STARTS.morning) return 'night';
  if (hour < DAYPART_STARTS.midday) return 'morning';
  if (hour < DAYPART_STARTS.evening) return 'midday';
  return 'evening';
}
