import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/pg'
import { getServerProfileId } from '@/lib/profile-server'

export const dynamic = 'force-dynamic'

export async function GET() {
  const profileId = await getServerProfileId()
  const rows = await query(
    'SELECT * FROM liked_videos WHERE profile_id = $1 ORDER BY liked_at DESC',
    [profileId],
  )
  return NextResponse.json(rows)
}

export async function POST(req: NextRequest) {
  const profileId = await getServerProfileId()
  const { video_id, title, author, length_seconds } = await req.json()
  await query(
    `INSERT INTO liked_videos (profile_id, video_id, title, author, length_seconds)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (profile_id, video_id) DO NOTHING`,
    [profileId, video_id, title, author, length_seconds],
  )
  return new NextResponse(null, { status: 204 })
}
