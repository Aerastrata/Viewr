import { NextRequest, NextResponse } from 'next/server'

const BACKEND_URL = process.env.BACKEND_URL ?? 'http://backend:8000'

export const dynamic = 'force-dynamic'

// POST /api/cards — render-ready cards for an arbitrary set of video ids.
// Mirrors resolveSavedRows' server-side enrichment so native clients can turn
// minimal library/history rows (id + title) into full cards (avatar, length,
// authorId, views) in a single batched call.
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}))
  const videoIds = Array.isArray(body?.video_ids) ? body.video_ids : []
  if (!videoIds.length) return NextResponse.json({ cards: {} })
  const upstream = await fetch(`${BACKEND_URL}/cards`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ video_ids: videoIds }),
  })
  const data = await upstream.json().catch(() => ({ cards: {} }))
  return NextResponse.json(data, { status: upstream.status })
}
