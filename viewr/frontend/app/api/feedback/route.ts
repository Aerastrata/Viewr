import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/pg'
import { getServerProfileId } from '@/lib/profile-server'

export const dynamic = 'force-dynamic'

const KINDS = new Set(['not_interested', 'block_channel'])

// Records a negative-feedback signal from the card "..." menu. The rec engine
// reads this table to hide rejected videos and (auto-)mute channels.
export async function POST(req: NextRequest) {
  const profileId = await getServerProfileId()
  const { video_id, channel, kind } = await req.json()

  if (!KINDS.has(kind)) {
    return NextResponse.json({ error: 'invalid kind' }, { status: 400 })
  }
  if (kind === 'not_interested' && !video_id) {
    return NextResponse.json({ error: 'video_id required' }, { status: 400 })
  }
  if (kind === 'block_channel' && !channel) {
    return NextResponse.json({ error: 'channel required' }, { status: 400 })
  }

  await query(
    `INSERT INTO feedback (profile_id, video_id, channel, kind)
     VALUES ($1, $2, $3, $4)`,
    [profileId, video_id ?? null, channel ?? null, kind],
  )
  return new NextResponse(null, { status: 204 })
}
