import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/pg'
import { getServerProfileId } from '@/lib/profile-server'

export const dynamic = 'force-dynamic'

// GET /api/playlists — playlists for the active profile, with item count and a
// cover video id (the most recently added item) for the grid thumbnail. When
// ?video_id=<id> is supplied, each row also gets `has_video` for the
// add-to-playlist menu's checkmarks.
export async function GET(req: NextRequest) {
  const profileId = await getServerProfileId()
  const videoId = req.nextUrl.searchParams.get('video_id')
  const rows = await query(
    `SELECT p.id, p.title, p.description, p.visibility, p.updated_at,
            COUNT(i.id)::int AS item_count,
            (SELECT video_id FROM playlist_items
              WHERE playlist_id = p.id ORDER BY added_at DESC LIMIT 1) AS cover_video_id,
            EXISTS (
              SELECT 1 FROM playlist_items
               WHERE playlist_id = p.id AND video_id = $2
            ) AS has_video
       FROM playlists p
       LEFT JOIN playlist_items i ON i.playlist_id = p.id
      WHERE p.profile_id = $1
      GROUP BY p.id
      ORDER BY p.updated_at DESC`,
    [profileId, videoId],
  )
  return NextResponse.json(rows)
}

// POST /api/playlists — create a playlist. Body: { title, description?, visibility? }
export async function POST(req: NextRequest) {
  const profileId = await getServerProfileId()
  const { title, description, visibility } = await req.json()
  const trimmed = (title ?? '').trim()
  if (!trimmed) return NextResponse.json({ error: 'title required' }, { status: 400 })
  const vis = visibility === 'public' ? 'public' : 'private'
  const rows = await query<{ id: number }>(
    `INSERT INTO playlists (profile_id, title, description, visibility)
     VALUES ($1, $2, $3, $4) RETURNING id`,
    [profileId, trimmed, description?.trim() || null, vis],
  )
  return NextResponse.json({ id: rows[0].id }, { status: 201 })
}
