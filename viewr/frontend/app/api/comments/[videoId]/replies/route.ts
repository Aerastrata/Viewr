/**
 * Replies to a single comment. The client passes the opaque `token` (Piped's
 * per-comment `repliesPage`) it got with the parent comment; we delegate to
 * getCommentReplies(), which pages the backend.
 */
import { NextRequest, NextResponse } from 'next/server'
import { getCommentReplies } from '@/lib/server-api'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest, { params }: { params: Promise<{ videoId: string }> }) {
  const { videoId } = await params
  const token = req.nextUrl.searchParams.get('token')
  if (!token) {
    return NextResponse.json({ comments: [], nextpage: null, error: 'missing token' }, { status: 400 })
  }
  try {
    const data = await getCommentReplies(videoId, token)
    return NextResponse.json(data)
  } catch {
    return NextResponse.json({ comments: [], nextpage: null, error: 'replies failed' }, { status: 502 })
  }
}
