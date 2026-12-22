'use client'

/**
 * Single source of truth for the active profile on the client.
 *
 * The active profile id lives in a cookie (not localStorage) so that
 * server-rendered pages and API routes can read it too — every same-origin
 * request carries the cookie automatically, so history/library/recommendations
 * all scope to the right family member without threading an id through props.
 */
import { COOKIE, DEFAULT_PROFILE } from './profile-constants'
export { COOKIE, DEFAULT_PROFILE }
// Persist the choice for a year; it's a preference, not a session.
const MAX_AGE = 60 * 60 * 24 * 365

export function getProfileId(): string {
  if (typeof document === 'undefined') return DEFAULT_PROFILE
  const match = document.cookie.match(new RegExp(`(?:^|; )${COOKIE}=([^;]*)`))
  return match ? decodeURIComponent(match[1]) : DEFAULT_PROFILE
}

export function setProfileId(id: string): void {
  if (typeof document === 'undefined') return
  document.cookie = `${COOKIE}=${encodeURIComponent(id)}; path=/; max-age=${MAX_AGE}; samesite=lax`
}
