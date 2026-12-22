import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/pg'
import { getServerProfileId } from '@/lib/profile-server'

export const dynamic = 'force-dynamic'

// POST /api/playlists/:id/items — add a video. Body: { video_id, title, author, length_seconds }
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const profileId = await getServerProfileId()
  const { video_id, title, author, length_seconds } = await req.json()
  if (!video_id) return NextResponse.json({ error: 'video_id required' }, { status: 400 })

  // Verify the playlist belongs to the active profile before mutating it.
  const owned = await query('SELECT 1 FROM playlists WHERE id = $1 AND profile_id = $2', [id, profileId])
  if (!owned.length) return NextResponse.json({ error: 'not found' }, { status: 404 })

  await query(
    `INSERT INTO playlist_items (playlist_id, video_id, title, author, length_seconds)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (playlist_id, video_id) DO NOTHING`,
    [id, video_id, title ?? null, author ?? null, length_seconds ?? null],
  )
  await query('UPDATE playlists SET updated_at = NOW() WHERE id = $1', [id])
  return new NextResponse(null, { status: 204 })
}
