import { NextRequest, NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { COOKIE } from '@/lib/profile-constants'
import { bearerFromHeader, revokeSession } from '@/lib/sessions'

export const dynamic = 'force-dynamic'

// POST /api/auth/logout — clears the web session cookie and, when an app sends
// its bearer token, revokes that session server-side so the token stops working.
export async function POST(req: NextRequest) {
  const store = await cookies()
  store.set(COOKIE, '', { path: '/', maxAge: 0 })
  const token = bearerFromHeader(req.headers.get('authorization'))
  if (token) await revokeSession(token)
  return new NextResponse(null, { status: 204 })
}
