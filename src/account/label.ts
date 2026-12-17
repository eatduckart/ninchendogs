/**
 * What the account line may show of the player: the display name, or a masked email at most.
 * Nothing here is ever logged.
 */

const NAME_MAX = 40;

/** The display name (trimmed, at most 40 characters), else a masked email (a•••@example.com), else null. */
export function accountLabel(displayName: string | null, email: string | null): string | null {
  const name = displayName?.trim().replace(/\s+/g, ' ') ?? '';
  if (name) return name.length > NAME_MAX ? `${name.slice(0, NAME_MAX - 1).trimEnd()}…` : name;
  return maskEmail(email);
}

/** a•••@example.com: the first character, then the domain. Null when it is not an address. */
export function maskEmail(email: string | null): string | null {
  const at = email?.lastIndexOf('@') ?? -1;
  if (!email || at < 1 || at === email.length - 1) return null;
  return `${email[0]}•••${email.slice(at)}`;
}

/** S•••: the first character of a display name only, for the dev panel. Null without a name. */
export function maskName(displayName: string | null): string | null {
  const name = displayName?.trim() ?? '';
  return name ? `${Array.from(name)[0]}•••` : null;
}

/** The first 6 characters of a user id, for the dev panel; never the whole id. */
export function shortUid(uid: string | null): string | null {
  return uid ? `${uid.slice(0, 6)}…` : null;
}
