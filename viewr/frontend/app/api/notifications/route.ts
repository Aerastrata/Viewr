import { NextResponse } from 'next/server'
import { query } from '@/lib/pg'
import { getServerProfileId } from '@/lib/profile-server'
import { getSubscriptionVideos } from '@/lib/server-api'
import type { Video } from '@/lib/types'

export const dynamic = 'force-dynamic'

// GET /api/notifications — recent uploads from subscribed channels whose bell
// isn't set to 'none', newest first, plus how many are newer than the last time
// the profile opened the bell (drives the blue dot).
export async function GET() {
  const profileId = await getServerProfileId()

  const [subs, profileRows] = await Promise.all([
    query<{ channel_id: string }>(
      "SELECT channel_id FROM subscriptions WHERE profile_id = $1 AND notify_level <> 'none'",
      [profileId],
    ),
    query<{ notifications_seen_at: string | null }>(
      'SELECT notifications_seen_at FROM profiles WHERE id = $1',
      [profileId],
    ),
  ])

  const channelIds = subs.map(s => s.channel_id)
  const videos: Video[] = channelIds.length
    ? (await getSubscriptionVideos(channelIds, 3)).slice(0, 30)
    : []

  const seenAt = profileRows[0]?.notifications_seen_at
  const seenMs = seenAt ? new Date(seenAt).getTime() / 1000 : 0
  const unseenCount = videos.filter(v => (v.published ?? 0) > seenMs).length

  return NextResponse.json({ videos, unseenCount, seenAt: seenAt ?? null })
}

// POST /api/notifications — mark all current notifications as seen (clears the dot).
export async function POST() {
  const profileId = await getServerProfileId()
  await query('UPDATE profiles SET notifications_seen_at = NOW() WHERE id = $1', [profileId])
  return new NextResponse(null, { status: 204 })
}
