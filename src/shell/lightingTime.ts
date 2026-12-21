/** Visual time only. A developer can hold an ordinary local hour for a review capture. */
export function lightingTime(keepDaytime: boolean, devMode: boolean, search: string, now = new Date()): Date | null {
  if (keepDaytime) return null;
  if (!devMode) return now;
  const value = new URLSearchParams(search).get('lightHour');
  if (value === null || !/^\d{1,2}$/.test(value)) return now;
  const hour = Number(value);
  if (hour >= 24) return now;
  const fixed = new Date(now);
  fixed.setHours(hour, 0, 0, 0);
  return fixed;
}
