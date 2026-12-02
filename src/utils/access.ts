import { httpStatus } from './apiErrors';

/** Who is looking: a signed-in member, a visitor reading one instance, or nobody yet. */
export type Access = 'member' | 'guest' | 'none';

export function accessOf(hasCredentials: boolean, guestInstance: string | null): Access {
  if (hasCredentials) return 'member';
  return guestInstance ? 'guest' : 'none';
}

/** Statuses a server answers an unauthenticated read with when it is restricted (Mastodon 4.5 `timeline_access` answers 422). */
const REFUSED_STATUSES = new Set([401, 403, 422]);

export function isReadRefused(err: unknown): boolean {
  const status = httpStatus(err);
  return status !== undefined && REFUSED_STATUSES.has(status);
}

/** Button and notice text for a write action a visitor cannot take: "Sign in to reply". */
export function signInTo(action: string): string {
  return `Sign in to ${action}`;
}
