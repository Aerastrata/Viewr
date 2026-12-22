import { type NextRequest, NextResponse } from 'next/server'
import { getExploreFeed } from '@/lib/server-api'

export const dynamic = 'force-dynamic'

/**
 * One page of an explore category, so the tabs can lazy-load like the home and
 * subscription grids. ?category selects the feed ('trending' or a search-backed
 * category); ?page is 1-based. Returns { videos, hasMore } — hasMore=false (or an
 * empty videos array) signals the client to stop loading.
 */
export async function GET(req: NextRequest) {
  const params = req.nextUrl.searchParams
  const category = params.get('category') ?? 'trending'
  const page = Math.max(1, Number(params.get('page') ?? 1) || 1)
  const { videos, hasMore } = await getExploreFeed(category, page)
  return NextResponse.json({ videos, hasMore })
}
