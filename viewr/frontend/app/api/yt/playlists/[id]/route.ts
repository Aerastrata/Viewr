import { type NextRequest, NextResponse } from 'next/server'
import { getPlaylist } from '@/lib/server-api'
import { resolveProviderConfig } from '@/lib/providers/config'

export const dynamic = 'force-dynamic'

// GET /api/yt/playlists/{id} — a YouTube playlist's videos (opening a creator
// playlist). Piped's playlist extraction is slow/flaky, so allow a generous
// timeout; a success is cached (shared with the web), making later opens instant.
export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const p = await getPlaylist(id, 30_000, await resolveProviderConfig())
  if (!p) {
    return NextResponse.json(
      { error: 'playlist extraction timed out', videos: [] },
      { status: 200 },
    )
  }
  return NextResponse.json(p)
}
