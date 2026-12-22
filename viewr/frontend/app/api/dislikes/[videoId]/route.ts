import { NextRequest, NextResponse } from 'next/server'
import { getDislikes } from '@/lib/server-api'

export const dynamic = 'force-dynamic'

// GET /api/dislikes/{videoId}
// Estimated dislike count from the Return YouTube Dislike archive, since
// YouTube/Piped no longer expose a public one. Kept off the shared video-detail
// route so card/grid backfills don't fan out a lookup per card. Best-effort:
// returns 0 when the service is slow/unreachable so the UI just hides the count.
export async function GET(_req: NextRequest, { params }: { params: Promise<{ videoId: string }> }) {
  const { videoId } = await params
  if (!/^[\w-]{11}$/.test(videoId)) {
    return NextResponse.json({ error: 'invalid video id' }, { status: 400 })
  }
  return NextResponse.json({ dislikes: await getDislikes(videoId) })
}
