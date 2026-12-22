import { type NextRequest, NextResponse } from 'next/server'
import { getChannelPlaylists } from '@/lib/server-api'

export const dynamic = 'force-dynamic'

// GET /api/channels/{id}/playlists — the creator's playlists (Playlists tab).
export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return NextResponse.json(await getChannelPlaylists(id))
}
