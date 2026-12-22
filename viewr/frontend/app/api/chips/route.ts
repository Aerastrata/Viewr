import { NextRequest, NextResponse } from 'next/server'
import { getServerProfileId } from '@/lib/profile-server'

const BACKEND_URL = process.env.BACKEND_URL ?? 'http://backend:8000'

export const dynamic = 'force-dynamic'

// Chip bar contents for the home feed: the active profile's most-watched tags
// first, padded with the global baseline. Returns an empty list when the tag
// system is disabled on the backend, so the UI hides the bar.
export async function GET(req: NextRequest) {
  const profileId = req.nextUrl.searchParams.get('profile_id') ?? (await getServerProfileId())
  const url = new URL(`${BACKEND_URL}/chips`)
  url.searchParams.set('profile_id', profileId)
  try {
    const upstream = await fetch(url.toString())
    const data = await upstream.json()
    return NextResponse.json(data, { status: upstream.status })
  } catch {
    // Backend unreachable — degrade to no chips rather than erroring the page.
    return NextResponse.json({ chips: [] })
  }
}
