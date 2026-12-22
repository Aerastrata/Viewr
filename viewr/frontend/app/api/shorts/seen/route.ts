import { NextRequest, NextResponse } from 'next/server'
import { getServerProfileId } from '@/lib/profile-server'

const BACKEND_URL = process.env.BACKEND_URL ?? 'http://backend:8000'

export const dynamic = 'force-dynamic'

/**
 * Marks a Short as seen for the active profile — the dedup signal that stops the
 * Shorts shelf resurfacing clips the user has already scrolled past. Distinct
 * from `/api/watch` (the >=70% "watched" signal that feeds taste).
 */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}))
  const videoId = body?.video_id
  if (!videoId) {
    return NextResponse.json({ error: 'video_id required' }, { status: 400 })
  }
  const profileId = body?.profile_id ?? (await getServerProfileId())
  const upstream = await fetch(`${BACKEND_URL}/shorts/seen`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ video_id: videoId, profile_id: profileId }),
  })
  return new NextResponse(null, { status: upstream.status })
}
