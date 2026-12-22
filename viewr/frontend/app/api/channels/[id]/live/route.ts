import { NextRequest, NextResponse } from 'next/server'
import { getChannelLive } from '@/lib/server-api'

export const dynamic = 'force-dynamic'

// GET /api/channels/{id}/live?page=N — a page of the channel's live streams,
// with any active broadcast floated to the front on page 1.
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!/^UC[\w-]{22}$/.test(id)) return NextResponse.json({ videos: [], hasMore: false })
  const page = Math.max(1, Number(req.nextUrl.searchParams.get('page')) || 1)
  const data = await getChannelLive(id, page)
  return NextResponse.json(data)
}
