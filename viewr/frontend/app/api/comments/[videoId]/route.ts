/**
 * Watch-page comments for the browser. Delegates to getComments(), which fetches
 * from the backend. `limit` is the running depth the client asks for as it scrolls;
 * `sort` is top|new.
 */
import { NextRequest, NextResponse } from 'next/server'
import { getComments } from '@/lib/server-api'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest, { params }: { params: Promise<{ videoId: string }> }) {
  const { videoId } = await params
  const limit = Number(req.nextUrl.searchParams.get('limit')) || 20
  const sort = req.nextUrl.searchParams.get('sort') === 'new' ? 'new' : 'top'
  try {
    const data = await getComments(videoId, limit, sort)
    return NextResponse.json(data)
  } catch {
    return NextResponse.json(
      { comments: [], commentCount: null, hasMore: false, error: 'comments failed' },
      { status: 502 },
    )
  }
}
