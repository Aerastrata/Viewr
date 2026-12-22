import { NextRequest, NextResponse } from 'next/server'
import { getServerProfileId } from '@/lib/profile-server'

const BACKEND_URL = process.env.BACKEND_URL ?? 'http://backend:8000'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const limit = req.nextUrl.searchParams.get('limit') ?? '20'
  // Fall back to the active-profile cookie so the home feed follows the
  // selected family member without the caller passing an explicit id.
  const profileId = req.nextUrl.searchParams.get('profile_id') ?? (await getServerProfileId())
  // Video ids the client is already showing — excluded so load-more/refresh
  // return fresh picks rather than the same top neighbours.
  const exclude = req.nextUrl.searchParams.get('exclude') ?? ''
  // Tapped chip — a hard tag filter applied at retrieval by the backend.
  const tag = req.nextUrl.searchParams.get('tag') ?? ''
  // Watch-page "up next": anchors retrieval to the video being viewed so
  // suggestions are about the current video, not just the profile's history.
  const seed = req.nextUrl.searchParams.get('seed') ?? ''
  const url = new URL(`${BACKEND_URL}/recommendations`)
  url.searchParams.set('limit', limit)
  url.searchParams.set('profile_id', profileId)
  if (exclude) url.searchParams.set('exclude', exclude)
  if (tag) url.searchParams.set('tag', tag)
  if (seed) url.searchParams.set('seed', seed)
  const upstream = await fetch(url.toString())
  const data = await upstream.json()
  return NextResponse.json(data, { status: upstream.status })
}

export async function POST(req: NextRequest) {
  const body = await req.json()
  // Stamp the profile from the caller's auth (token for the app, cookie for the
  // web) so a watch is always attributed to the authenticated profile and can't
  // be spoofed via the body. The web client still works: it has no auth header,
  // so getServerProfileId falls back to its cookie — the same id it used to send.
  const profileId = await getServerProfileId()
  const upstream = await fetch(`${BACKEND_URL}/watch`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...body, profile_id: profileId }),
  })
  return new NextResponse(null, { status: upstream.status })
}
