import { NextRequest, NextResponse } from 'next/server'
import { getServerProfileId } from '@/lib/profile-server'

const BACKEND_URL = process.env.BACKEND_URL ?? 'http://backend:8000'

export const dynamic = 'force-dynamic'

// The rec engine's inferred taste profile, as weighted canonical tags. Backs
// the "Your data" page. Degrades to an empty profile if the backend is
// unreachable so the page still renders.
export async function GET(req: NextRequest) {
  const profileId = req.nextUrl.searchParams.get('profile_id') ?? (await getServerProfileId())
  const url = new URL(`${BACKEND_URL}/taste`)
  url.searchParams.set('profile_id', profileId)
  try {
    const upstream = await fetch(url.toString())
    const data = await upstream.json()
    return NextResponse.json(data, { status: upstream.status })
  } catch {
    return NextResponse.json({
      tags: [], interests: [], creators: [], videos: 0, tagged: 0, enabled: false,
    })
  }
}
