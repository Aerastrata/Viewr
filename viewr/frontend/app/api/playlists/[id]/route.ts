import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/pg'
import { getServerProfileId } from '@/lib/profile-server'

export const dynamic = 'force-dynamic'

// GET /api/playlists/:id — playlist meta + ordered items (newest first).
export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const profileId = await getServerProfileId()
  const meta = await query(
    'SELECT id, title, description, visibility FROM playlists WHERE id = $1 AND profile_id = $2',
    [id, profileId],
  )
  if (!meta.length) return NextResponse.json({ error: 'not found' }, { status: 404 })
  const items = await query(
    `SELECT video_id, title, author, length_seconds
       FROM playlist_items WHERE playlist_id = $1 ORDER BY added_at DESC`,
    [id],
  )
  return NextResponse.json({ ...meta[0], items })
}

// PATCH /api/playlists/:id — update title / description / visibility.
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const profileId = await getServerProfileId()
  const body = await req.json()

  const sets: string[] = []
  const vals: unknown[] = []
  const set = (col: string, val: unknown) => { vals.push(val); sets.push(`${col} = $${vals.length}`) }

  if (typeof body.title === 'string' && body.title.trim()) set('title', body.title.trim())
  if ('description' in body) set('description', body.description?.trim() || null)
  if (body.visibility === 'public' || body.visibility === 'private') set('visibility', body.visibility)
  if (!sets.length) return NextResponse.json({ error: 'nothing to update' }, { status: 400 })
  set('updated_at', new Date().toISOString())

  vals.push(id, profileId)
  await query(
    `UPDATE playlists SET ${sets.join(', ')} WHERE id = $${vals.length - 1} AND profile_id = $${vals.length}`,
    vals,
  )
  return new NextResponse(null, { status: 204 })
}

// DELETE /api/playlists/:id — remove the playlist (items cascade).
export async function DELETE(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const profileId = await getServerProfileId()
  await query('DELETE FROM playlists WHERE id = $1 AND profile_id = $2', [id, profileId])
  return new NextResponse(null, { status: 204 })
}
