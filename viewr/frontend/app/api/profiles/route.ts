import { NextRequest, NextResponse } from 'next/server'
import { query, DEFAULT_PROFILE } from '@/lib/pg'
import { hashPassword } from '@/lib/password'

export const dynamic = 'force-dynamic'

// GET /api/profiles — list all family profiles, oldest first ('Me' leads).
// Never leak password_hash; expose a `locked` flag instead.
export async function GET() {
  const rows = await query(
    `SELECT id, name, color, accent, avatar, email,
            (password_hash IS NOT NULL) AS locked
     FROM profiles ORDER BY created_at ASC`,
  )
  return NextResponse.json(rows)
}

// POST /api/profiles — create an account. Email + password are required (the
// email is the login identifier). Body: { name, email, password, color? }
export async function POST(req: NextRequest) {
  const { name, email, password, color } = await req.json()
  const trimmedName = (name ?? '').trim()
  const trimmedEmail = (email ?? '').trim()
  if (!trimmedName) return NextResponse.json({ error: 'name required' }, { status: 400 })
  if (!trimmedEmail) return NextResponse.json({ error: 'email required' }, { status: 400 })
  if (!password) return NextResponse.json({ error: 'password required' }, { status: 400 })

  const dupe = await query('SELECT 1 FROM profiles WHERE lower(email) = lower($1)', [trimmedEmail])
  if (dupe.length) return NextResponse.json({ error: 'email already in use' }, { status: 409 })

  // Readable slug plus a short random suffix to avoid collisions.
  const slug = trimmedName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
  const id = `${slug || 'profile'}-${Math.random().toString(36).slice(2, 6)}`
  const accent = color ?? '#3ea6ff'
  await query(
    `INSERT INTO profiles (id, name, color, accent, email, password_hash)
     VALUES ($1, $2, $3, $3, $4, $5)`,
    [id, trimmedName, accent, trimmedEmail, await hashPassword(password)],
  )
  return NextResponse.json({ id, name: trimmedName, email: trimmedEmail, color: accent }, { status: 201 })
}

// DELETE /api/profiles?id=... — remove a profile and its data. 'default' is protected.
export async function DELETE(req: NextRequest) {
  const id = req.nextUrl.searchParams.get('id')
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 })
  if (id === DEFAULT_PROFILE) {
    return NextResponse.json({ error: 'cannot delete default profile' }, { status: 400 })
  }
  await query('DELETE FROM watch_history WHERE profile_id = $1', [id])
  await query('DELETE FROM liked_videos WHERE profile_id = $1', [id])
  await query('DELETE FROM watch_later WHERE profile_id = $1', [id])
  await query('DELETE FROM subscriptions WHERE profile_id = $1', [id])
  await query('DELETE FROM profile_settings WHERE profile_id = $1', [id])
  await query('DELETE FROM profiles WHERE id = $1', [id])
  return new NextResponse(null, { status: 204 })
}
