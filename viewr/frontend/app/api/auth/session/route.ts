import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/pg'
import { getServerProfileId } from '@/lib/profile-server'
import { bearerFromHeader, resolveSession } from '@/lib/sessions'

export const dynamic = 'force-dynamic'

// GET /api/auth/session — whoami. Lets a native client validate a stored token
// on launch and a web client read its current profile.
//
// When a bearer token is presented it must resolve to a live session: a
// revoked/expired token returns 401 rather than silently falling back to the
// default profile (which getServerProfileId does for cookieless web reads).
export async function GET(req: NextRequest) {
  const token = bearerFromHeader(req.headers.get('authorization'))
  let profileId: string | null
  if (token) {
    profileId = await resolveSession(token)
    if (!profileId) return NextResponse.json({ error: 'unauthenticated' }, { status: 401 })
  } else {
    profileId = await getServerProfileId()
  }

  const rows = await query<{ id: string; name: string; avatar: string | null; color: string; accent: string }>(
    'SELECT id, name, avatar, color, accent FROM profiles WHERE id = $1',
    [profileId],
  )
  const row = rows[0]
  if (!row) return NextResponse.json({ error: 'unauthenticated' }, { status: 401 })
  return NextResponse.json(row)
}
