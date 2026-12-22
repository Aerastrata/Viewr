import { NextRequest, NextResponse } from 'next/server'
import { getChannel } from '@/lib/server-api'

export const dynamic = 'force-dynamic'

// GET /api/channels/{id}
// Channel metadata (banner, avatar, sub count, description, verified, tabs) for
// native clients; the web reads this server-side via getChannel during RSC render.
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!/^UC[\w-]{22}$/.test(id)) return NextResponse.json({ error: 'invalid channel id' }, { status: 400 })
  const channel = await getChannel(id)
  return NextResponse.json(channel)
}
