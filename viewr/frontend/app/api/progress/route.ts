import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/pg'
import { getServerProfileId } from '@/lib/profile-server'

export const dynamic = 'force-dynamic'

const isValidVideoId = (id: unknown): id is string =>
  typeof id === 'string' && /^[\w-]{11}$/.test(id)

// GET /api/progress?video_id=… — saved position for the active profile (or 0).
export async function GET(req: NextRequest) {
  const videoId = req.nextUrl.searchParams.get('video_id')
  if (!isValidVideoId(videoId)) return NextResponse.json({ position: 0 })
  const profileId = await getServerProfileId()
  const rows = await query<{ position: number; duration: number | null }>(
    'SELECT position, duration FROM playback_progress WHERE profile_id = $1 AND video_id = $2',
    [profileId, videoId],
  )
  return NextResponse.json(rows[0] ?? { position: 0 })
}

// POST /api/progress — upsert the active profile's playback position.
// Accepts { video_id, position, duration }. Called periodically by the player
// (also via sendBeacon, which posts text/plain — so we parse the body manually).
export async function POST(req: NextRequest) {
  let body: { video_id?: string; position?: number; duration?: number }
  try {
    body = JSON.parse(await req.text())
  } catch {
    return new NextResponse(null, { status: 400 })
  }

  const { video_id, position, duration } = body
  if (!isValidVideoId(video_id) || typeof position !== 'number' || !Number.isFinite(position)) {
    return new NextResponse(null, { status: 400 })
  }

  const profileId = await getServerProfileId()
  await query(
    `INSERT INTO playback_progress (profile_id, video_id, position, duration, updated_at)
       VALUES ($1, $2, $3, $4, NOW())
     ON CONFLICT (profile_id, video_id)
       DO UPDATE SET position = EXCLUDED.position,
                     duration = COALESCE(EXCLUDED.duration, playback_progress.duration),
                     updated_at = NOW()`,
    [profileId, video_id, Math.max(0, position), typeof duration === 'number' ? duration : null],
  )
  return new NextResponse(null, { status: 204 })
}
