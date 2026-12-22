import { randomBytes } from 'crypto'
import { query } from './pg'

/**
 * Opaque bearer tokens for native/thin-client apps. The web frontend keeps
 * using the profile cookie; apps that can't hold cookies send the token in an
 * Authorization header instead. Both resolve to a profile id, so the entire
 * API surface works for either client without per-route changes.
 */

// POST /api/auth/login issues one of these; the app stores it and replays it.
export async function createSession(profileId: string): Promise<string> {
  const token = randomBytes(32).toString('hex')
  await query('INSERT INTO sessions (token, profile_id) VALUES ($1, $2)', [token, profileId])
  return token
}

// Returns the profile id for a token, or null if unknown/revoked. Also bumps
// last_used_at so idle sessions can be reaped later if we ever want to.
export async function resolveSession(token: string): Promise<string | null> {
  const rows = await query<{ profile_id: string }>(
    'UPDATE sessions SET last_used_at = NOW() WHERE token = $1 RETURNING profile_id',
    [token],
  )
  return rows[0]?.profile_id ?? null
}

export async function revokeSession(token: string): Promise<void> {
  await query('DELETE FROM sessions WHERE token = $1', [token])
}

// Point an existing token at a different profile — how a token-authenticated
// app "switches profile" without re-logging-in (the web flips its cookie). The
// token stays the same; it just resolves to the new profile from now on.
// Returns false if the token is unknown/revoked.
export async function repointSession(token: string, profileId: string): Promise<boolean> {
  const rows = await query<{ token: string }>(
    'UPDATE sessions SET profile_id = $2, last_used_at = NOW() WHERE token = $1 RETURNING token',
    [token, profileId],
  )
  return rows.length > 0
}

// Pull a bearer token out of an Authorization header, if present.
export function bearerFromHeader(header: string | null | undefined): string | null {
  if (!header) return null
  const m = /^Bearer\s+(.+)$/i.exec(header.trim())
  return m ? m[1].trim() : null
}
