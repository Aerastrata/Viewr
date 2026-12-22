import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/pg'
import { hashPassword } from '@/lib/password'

export const dynamic = 'force-dynamic'

// GET /api/profiles/:id — single profile for the account page (no hash leaked).
export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const rows = await query(
    `SELECT id, name, color, accent, avatar, email,
            (password_hash IS NOT NULL) AS locked
     FROM profiles WHERE id = $1`,
    [id],
  )
  if (!rows.length) return NextResponse.json({ error: 'not found' }, { status: 404 })
  return NextResponse.json(rows[0])
}

// PATCH /api/profiles/:id — update editable fields. Body may include any of:
//   name, email, avatar (data URL or null), accent, color.
// Password handling: `password` (non-empty) sets/changes the lock; passing
// `password: ''` or `clearPassword: true` removes it; omitting leaves it as-is.
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const body = await req.json()

  const sets: string[] = []
  const vals: unknown[] = []
  const set = (col: string, val: unknown) => {
    vals.push(val)
    sets.push(`${col} = $${vals.length}`)
  }

  if (typeof body.name === 'string' && body.name.trim()) set('name', body.name.trim())
  if ('email' in body) set('email', body.email || null)
  if ('avatar' in body) set('avatar', body.avatar || null)
  if (typeof body.accent === 'string') set('accent', body.accent)
  if (typeof body.color === 'string') set('color', body.color)

  if (body.clearPassword || body.password === '') {
    set('password_hash', null)
  } else if (typeof body.password === 'string' && body.password.length > 0) {
    set('password_hash', await hashPassword(body.password))
  }

  if (!sets.length) return NextResponse.json({ error: 'nothing to update' }, { status: 400 })

  vals.push(id)
  await query(`UPDATE profiles SET ${sets.join(', ')} WHERE id = $${vals.length}`, vals)
  return new NextResponse(null, { status: 204 })
}
