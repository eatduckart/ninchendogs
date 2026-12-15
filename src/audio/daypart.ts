/**
 * Which Home Again track suits the hour. Local time on the player's device; read only by the
 * audio engine (the simulation never sees the clock).
 */
export const DAYPARTS = ['morning', 'midday', 'evening'] as const;
export type Daypart = (typeof DAYPARTS)[number];

/** Morning 05:00-10:59, midday 11:00-16:59, evening 17:00-04:59. */
export function daypartAt(date: Date): Daypart {
  const hour = date.getHours();
  if (hour >= 5 && hour < 11) return 'morning';
  if (hour >= 11 && hour < 17) return 'midday';
  return 'evening';
}

/**
 * The start of each track's SHA-256 (public/audio/RECEIPT.json). The host and the service worker
 * keep audio for good, so a track's URL changes with its content; tracks.test.ts checks these.
 */
export const MUSIC_VERSIONS: Readonly<Record<Daypart, string>> = {
  morning: '79b750ee73b7',
  midday: 'b279d1d920fd',
  evening: '7c19ef7b238f',
};

/** Served URL of a daypart's track, versioned by its content (files and hashes in public/audio/RECEIPT.json). */
export function musicUrl(daypart: Daypart, base: string = import.meta.env.BASE_URL): string {
  return `${base}audio/music/home-again-${daypart}.mp3?v=${MUSIC_VERSIONS[daypart]}`;
}
