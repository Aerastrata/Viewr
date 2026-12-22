import { NextRequest, NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { query } from '@/lib/pg'
import { verifyPassword } from '@/lib/password'
import { COOKIE } from '@/lib/profile-constants'
import { createSession } from '@/lib/sessions'

export const dynamic = 'force-dynamic'

const MAX_AGE = 60 * 60 * 24 * 365

// POST /api/auth/login — { email, password }. On success sets the active
// profile cookie (the session) for the web frontend AND returns a bearer
// token so native/thin-client apps that can't hold cookies can authenticate
// every subsequent request with an Authorization header.
export async function POST(req: NextRequest) {
  const { email, password } = await req.json()
  const rows = await query<{ id: string; password_hash: string | null }>(
    'SELECT id, password_hash FROM profiles WHERE lower(email) = lower($1)',
    [(email ?? '').trim()],
  )
  const row = rows[0]
  if (!row || !row.password_hash || !(await verifyPassword(password ?? '', row.password_hash))) {
    return NextResponse.json({ error: 'invalid credentials' }, { status: 401 })
  }
  const store = await cookies()
  store.set(COOKIE, row.id, { path: '/', maxAge: MAX_AGE, sameSite: 'lax' })
  const token = await createSession(row.id)
  return NextResponse.json({ ok: true, id: row.id, token })
}
