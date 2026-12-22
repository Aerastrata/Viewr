import { NextResponse } from 'next/server'
import { query } from '@/lib/pg'
import { getServerProfileId } from '@/lib/profile-server'

export const dynamic = 'force-dynamic'

// DELETE /api/history/:videoId — remove a single video from the active profile
export async function DELETE(_: Request, { params }: { params: Promise<{ videoId: string }> }) {
  const { videoId } = await params
  const profileId = await getServerProfileId()
  await query('DELETE FROM watch_history WHERE profile_id = $1 AND video_id = $2', [profileId, videoId])
  return new NextResponse(null, { status: 204 })
}
