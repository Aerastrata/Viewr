import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/pg'
import { getServerProfileId } from '@/lib/profile-server'

export const dynamic = 'force-dynamic'

// DELETE /api/playlists/:id/items/:videoId — remove a video from the playlist.
export async function DELETE(_: NextRequest, { params }: { params: Promise<{ id: string; videoId: string }> }) {
  const { id, videoId } = await params
  const profileId = await getServerProfileId()
  const owned = await query('SELECT 1 FROM playlists WHERE id = $1 AND profile_id = $2', [id, profileId])
  if (!owned.length) return NextResponse.json({ error: 'not found' }, { status: 404 })

  await query('DELETE FROM playlist_items WHERE playlist_id = $1 AND video_id = $2', [id, videoId])
  return new NextResponse(null, { status: 204 })
}
