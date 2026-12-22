import { cookies, headers } from 'next/headers'
import { COOKIE, DEFAULT_PROFILE } from './profile-constants'
import { bearerFromHeader, resolveSession } from './sessions'

/**
 * Server-side resolution of the active profile, for use in server components
 * and route handlers. Mirrors getProfileId() on the client.
 *
 * Two clients are supported through this single helper, so every API route
 * works for both without per-route changes:
 *   - Web frontend: the `viewr_profile` cookie.
 *   - Native/thin-client app: an `Authorization: Bearer <token>` header (or
 *     `X-Profile-Id` for unauthenticated/dev reads), resolved via the sessions
 *     table. Only hit the DB when such a header is actually present.
 */
export async function getServerProfileId(): Promise<string> {
  const h = await headers()

  const token = bearerFromHeader(h.get('authorization'))
  if (token) {
    const profileId = await resolveSession(token)
    if (profileId) return profileId
  }

  const explicit = h.get('x-profile-id')
  if (explicit) return explicit

  const store = await cookies()
  return store.get(COOKIE)?.value || DEFAULT_PROFILE
}
