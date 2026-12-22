import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/pg'
import { getServerProfileId } from '@/lib/profile-server'
import { getChannel } from '@/lib/server-api'

export const dynamic = 'force-dynamic'

// GET /api/subscriptions — channels the active profile subscribes to.
export async function GET() {
  const profileId = await getServerProfileId()
  const rows = await query(
    'SELECT channel_id, author, avatar, notify_level, subscribed_at FROM subscriptions WHERE profile_id = $1 ORDER BY author ASC',
    [profileId],
  )

  // Some subscriptions were saved without an avatar (subscribed from a card/detail
  // whose uploaderAvatar was absent), so they render as initials. Resolve those
  // lazily from the channel page and persist, so the fix sticks and the rail
  // fills in from then on. Best-effort, in parallel — a channel that won't
  // resolve just keeps its initial.
  const missing = rows.filter((r) => !r.avatar)
  if (missing.length) {
    await Promise.allSettled(
      missing.map(async (r) => {
        const avatar = (await getChannel(r.channel_id)).authorThumbnails?.[0]?.url
        if (avatar) {
          r.avatar = avatar
          await query(
            'UPDATE subscriptions SET avatar = $1 WHERE profile_id = $2 AND channel_id = $3',
            [avatar, profileId, r.channel_id],
          )
        }
      }),
    )
  }

  return NextResponse.json(rows)
}

// POST /api/subscriptions — { channel_id, author, avatar }. Idempotent.
export async function POST(req: NextRequest) {
  const profileId = await getServerProfileId()
  const { channel_id, author, avatar } = await req.json()
  if (!channel_id) return NextResponse.json({ error: 'channel_id required' }, { status: 400 })
  await query(
    `INSERT INTO subscriptions (profile_id, channel_id, author, avatar)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (profile_id, channel_id) DO UPDATE SET
       author = COALESCE(EXCLUDED.author, subscriptions.author),
       avatar = COALESCE(EXCLUDED.avatar, subscriptions.avatar)`,
    [profileId, channel_id, author ?? null, avatar ?? null],
  )
  return new NextResponse(null, { status: 204 })
}
