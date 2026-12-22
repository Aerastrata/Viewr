import { type NextRequest, NextResponse } from 'next/server'
import { getServerProfileId } from '@/lib/profile-server'
import { getSubscriptionFeedPage } from '@/lib/subscription-feed'

export const dynamic = 'force-dynamic'

/**
 * One ranked page of the personalized subscription feed, so the client can keep
 * loading like the home grid. ?page is 1-based; each page pulls the next upload
 * page from every subscribed channel. Returns { videos } — empty array signals
 * "no more".
 */
export async function GET(req: NextRequest) {
  const page = Math.max(1, Number(req.nextUrl.searchParams.get('page') ?? 1) || 1)
  const profileId = await getServerProfileId()
  const { batch } = await getSubscriptionFeedPage(profileId, page)
  return NextResponse.json({ videos: batch })
}
