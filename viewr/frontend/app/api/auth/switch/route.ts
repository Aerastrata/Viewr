import { NextRequest, NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { query } from '@/lib/pg'
import { verifyPassword } from '@/lib/password'
import { COOKIE } from '@/lib/profile-constants'
import { bearerFromHeader, repointSession } from '@/lib/sessions'

export const dynamic = 'force-dynamic'

const MAX_AGE = 60 * 60 * 24 * 365

// POST /api/auth/switch — { profileId, password? }. Switch the active profile
// without re-logging-in: a token-authenticated app repoints its session to the
// target profile; the web flips its cookie. A locked target requires the right
// password (mirrors the web's unlock gate). Returns the switched-to profile.
export async function POST(req: NextRequest) {
  const { profileId, password } = await req.json().catch(() => ({}))
  if (!profileId || typeof profileId !== 'string') {
    return NextResponse.json({ error: 'profileId required' }, { status: 400 })
  }

  const rows = await query<{ id: string; name: string; avatar: string | null; color: string; accent: string; password_hash: string | null }>(
    'SELECT id, name, avatar, color, accent, password_hash FROM profiles WHERE id = $1',
    [profileId],
  )
  const profile = rows[0]
  if (!profile) return NextResponse.json({ error: 'not found' }, { status: 404 })

  // Gate locked profiles on the password, exactly like the web switcher.
  if (profile.password_hash) {
    const ok = typeof password === 'string' && (await verifyPassword(password, profile.password_hash))
    if (!ok) return NextResponse.json({ error: 'invalid password' }, { status: 401 })
  }

  // App client: repoint its bearer token. Web client: flip the cookie.
  const token = bearerFromHeader(req.headers.get('authorization'))
  if (token) {
    const ok = await repointSession(token, profileId)
    if (!ok) return NextResponse.json({ error: 'unauthenticated' }, { status: 401 })
  } else {
    const store = await cookies()
    store.set(COOKIE, profileId, { path: '/', maxAge: MAX_AGE, sameSite: 'lax' })
  }

  return NextResponse.json({
    id: profile.id,
    name: profile.name,
    avatar: profile.avatar,
    color: profile.color,
    accent: profile.accent,
  })
}
