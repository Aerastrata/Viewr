import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/pg'
import { getServerProfileId } from '@/lib/profile-server'

export const dynamic = 'force-dynamic'

const NOTIFY_LEVELS = ['all', 'personalized', 'none'] as const

// GET /api/subscriptions/<channelId> — { subscribed, notifyLevel } for the profile.
export async function GET(_: Request, { params }: { params: Promise<{ channelId: string }> }) {
  const { channelId } = await params
  const profileId = await getServerProfileId()
  const rows = await query<{ notify_level: string }>(
    'SELECT notify_level FROM subscriptions WHERE profile_id = $1 AND channel_id = $2',
    [profileId, channelId],
  )
  return NextResponse.json({
    subscribed: rows.length > 0,
    notifyLevel: rows[0]?.notify_level ?? 'all',
  })
}

// PATCH /api/subscriptions/<channelId> — { notifyLevel } update the bell preference.
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ channelId: string }> }) {
  const { channelId } = await params
  const profileId = await getServerProfileId()
  const { notifyLevel } = await req.json()
  if (!NOTIFY_LEVELS.includes(notifyLevel)) {
    return NextResponse.json({ error: 'invalid notifyLevel' }, { status: 400 })
  }
  await query(
    'UPDATE subscriptions SET notify_level = $3 WHERE profile_id = $1 AND channel_id = $2',
    [profileId, channelId, notifyLevel],
  )
  return new NextResponse(null, { status: 204 })
}

// DELETE /api/subscriptions/<channelId> — unsubscribe.
export async function DELETE(_: Request, { params }: { params: Promise<{ channelId: string }> }) {
  const { channelId } = await params
  const profileId = await getServerProfileId()
  await query('DELETE FROM subscriptions WHERE profile_id = $1 AND channel_id = $2', [profileId, channelId])
  return new NextResponse(null, { status: 204 })
}
