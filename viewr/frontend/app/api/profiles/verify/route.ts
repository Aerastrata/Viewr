import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/pg'
import { verifyPassword } from '@/lib/password'

export const dynamic = 'force-dynamic'

// POST /api/profiles/verify — { id, password } -> { ok }
// Gates switching INTO a password-locked profile. Unlocked profiles pass.
export async function POST(req: NextRequest) {
  const { id, password } = await req.json()
  const rows = await query<{ password_hash: string | null }>(
    'SELECT password_hash FROM profiles WHERE id = $1',
    [id],
  )
  if (!rows.length) return NextResponse.json({ ok: false }, { status: 404 })
  const hash = rows[0].password_hash
  if (!hash) return NextResponse.json({ ok: true })
  const ok = typeof password === 'string' && (await verifyPassword(password, hash))
  return NextResponse.json({ ok })
}
