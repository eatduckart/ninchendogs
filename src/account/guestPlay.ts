import type { SignInHost } from '../config/firebase';

/** D33. Hosted sign-in stays on hold until the owner clears it. Local emulators stay available. */
const HOSTED_GUEST_ONLY = true;

export function guestOnlyFor(host: SignInHost): boolean {
  return HOSTED_GUEST_ONLY && (host === 'live' || host === 'preview');
}
