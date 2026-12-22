import { NextRequest, NextResponse } from 'next/server'
import { getServerProfileId } from '@/lib/profile-server'

const BACKEND_URL = process.env.BACKEND_URL ?? 'http://backend:8000'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const limit = req.nextUrl.searchParams.get('limit') ?? '24'
  // Follow the active-profile cookie/token so the shelf reflects the selected
  // family member's subscriptions, like the recommendations feed does.
  const profileId = req.nextUrl.searchParams.get('profile_id') ?? (await getServerProfileId())
  const url = new URL(`${BACKEND_URL}/shorts`)
  url.searchParams.set('limit', limit)
  url.searchParams.set('profile_id', profileId)
  if (req.nextUrl.searchParams.get('refresh')) url.searchParams.set('refresh', 'true')
  const upstream = await fetch(url.toString())
  const data = await upstream.json()
  return NextResponse.json(data, { status: upstream.status })
}
