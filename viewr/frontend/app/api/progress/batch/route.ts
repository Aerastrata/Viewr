import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/pg'
import { getServerProfileId } from '@/lib/profile-server'

export const dynamic = 'force-dynamic'

const isValidVideoId = (id: unknown): id is string =>
  typeof id === 'string' && /^[\w-]{11}$/.test(id)

// POST /api/progress/batch — saved positions for many videos at once.
// Body: { ids: string[] }. Returns { [videoId]: { position, duration } } for
// the active profile, omitting videos with no saved progress. Lets a grid of
// VideoCards resolve their "watched" bars in a single round-trip.
export async function POST(req: NextRequest) {
  let body: { ids?: unknown }
  try {
    body = JSON.parse(await req.text())
  } catch {
    return new NextResponse(null, { status: 400 })
  }

  const ids = Array.isArray(body.ids) ? body.ids.filter(isValidVideoId) : []
  if (!ids.length) return NextResponse.json({})

  const profileId = await getServerProfileId()
  const rows = await query<{ video_id: string; position: number; duration: number | null }>(
    'SELECT video_id, position, duration FROM playback_progress WHERE profile_id = $1 AND video_id = ANY($2)',
    [profileId, ids],
  )

  const out: Record<string, { position: number; duration: number | null }> = {}
  for (const r of rows) out[r.video_id] = { position: r.position, duration: r.duration }
  return NextResponse.json(out)
}
