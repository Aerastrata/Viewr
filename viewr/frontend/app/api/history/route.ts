import { NextResponse } from 'next/server'
import { query } from '@/lib/pg'
import { getServerProfileId } from '@/lib/profile-server'

export const dynamic = 'force-dynamic'

// GET /api/history — most-recent unique watches for the active profile
export async function GET() {
  const profileId = await getServerProfileId()
  const rows = await query(`
    SELECT * FROM (
      SELECT DISTINCT ON (video_id)
        video_id, title, channel, watched_at, is_short
      FROM watch_history
      WHERE profile_id = $1
      ORDER BY video_id, watched_at DESC
    ) AS h
    ORDER BY watched_at DESC
    LIMIT 100
  `, [profileId])
  return NextResponse.json(rows)
}

// DELETE /api/history — clear the active profile's history
export async function DELETE() {
  const profileId = await getServerProfileId()
  await query('DELETE FROM watch_history WHERE profile_id = $1', [profileId])
  return new NextResponse(null, { status: 204 })
}
