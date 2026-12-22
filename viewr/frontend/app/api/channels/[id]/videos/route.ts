import { NextRequest, NextResponse } from 'next/server'
import { getChannelUploads, type ChannelVideoSort } from '@/lib/server-api'

export const dynamic = 'force-dynamic'

const SORTS: ChannelVideoSort[] = ['latest', 'popular', 'oldest']

// GET /api/channels/{id}/videos?sort=latest|popular|oldest&page=N
// A page of the channel's full upload history, ordered per `sort`.
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!/^UC[\w-]{22}$/.test(id)) return NextResponse.json({ videos: [], hasMore: false })
  const sortParam = req.nextUrl.searchParams.get('sort') as ChannelVideoSort | null
  const sort = sortParam && SORTS.includes(sortParam) ? sortParam : 'latest'
  const page = Math.max(1, Number(req.nextUrl.searchParams.get('page')) || 1)
  const data = await getChannelUploads(id, sort, page)
  return NextResponse.json(data)
}
