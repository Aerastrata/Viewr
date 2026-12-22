/**
 * Client-facing data proxy, backed by the self-hosted Piped stack via
 * server-api.ts so the Piped host never reaches the browser and responses keep
 * the canonical video shapes the client already understands.
 *
 * Only the handful of paths the client actually calls are routed:
 *   videos/{id}  (VideoGrid metadata),  trending  (TrendingTabs),  search.
 */
import { NextRequest, NextResponse } from 'next/server'
import { getVideo, getTrending, search } from '@/lib/server-api'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params
  const q = req.nextUrl.searchParams

  try {
    if (path[0] === 'videos' && path[1]) {
      // Grid/related card metadata only — cache it (the second arg is the
      // /streams revalidate TTL). Playback resolves via getVideo server-side
      // elsewhere with the default uncached TTL.
      return NextResponse.json(await getVideo(path[1], 1800))
    }
    if (path[0] === 'trending') {
      return NextResponse.json(await getTrending(q.get('region') ?? 'US'))
    }
    if (path[0] === 'search') {
      const query = q.get('q') ?? ''
      const extra: Record<string, string> = {}
      const type = q.get('type')
      if (type) extra.type = type
      return NextResponse.json(await search(query, extra))
    }
  } catch {
    return NextResponse.json({ error: 'upstream failed' }, { status: 502 })
  }

  return NextResponse.json({ error: 'not found' }, { status: 404 })
}
