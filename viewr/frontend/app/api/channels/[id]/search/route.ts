import { NextRequest, NextResponse } from 'next/server'
import { searchChannel } from '@/lib/server-api'

export const dynamic = 'force-dynamic'

// GET /api/channels/{id}/search?q=… — filtered search within one channel.
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const q = req.nextUrl.searchParams.get('q') ?? ''
  if (!/^UC[\w-]{22}$/.test(id)) return NextResponse.json([])
  const results = await searchChannel(id, q)
  return NextResponse.json(results)
}
