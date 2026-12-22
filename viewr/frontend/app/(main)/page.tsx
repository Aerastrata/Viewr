import Link from 'next/link'
import { cookies } from 'next/headers'
import { getRecommendedVideos, getSubscriptionVideos } from '@/lib/server-api'
import { query } from '@/lib/pg'
import { getServerProfileId } from '@/lib/profile-server'
import { VideoGrid, RECENT_FEED_COOKIE } from '@/components/ui/VideoGrid'
import type { Video } from '@/lib/types'

export const revalidate = 0

// Home is the personal feed: latest uploads from subscribed channels blended
// with the recommendation algorithm. General trending lives in /trending.
export default async function HomePage() {
  const profileId = await getServerProfileId()
  const subs = await query<{ channel_id: string }>(
    'SELECT channel_id FROM subscriptions WHERE profile_id = $1',
    [profileId],
  )
  const channelIds = subs.map(s => s.channel_id)

  // Videos this browser was shown recently (written by VideoGrid). Excluding
  // them makes the first feed fresh on load, instead of re-serving the same
  // top picks until the user hits Refresh.
  const cookieStore = await cookies()
  const recent = (cookieStore.get(RECENT_FEED_COOKIE)?.value ?? '').split(',').filter(Boolean)

  const [subVideos, recVideos] = await Promise.all([
    getSubscriptionVideos(channelIds, 8),
    getRecommendedVideos(25, profileId, recent),
  ])

  // First batch only — 25 videos. VideoGrid lazily loads the rest (25 at a
  // time, up to 200) as the user scrolls.
  const videos = interleave(subVideos, recVideos).slice(0, 25)

  if (!videos.length) {
    return (
      <div className="flex flex-col items-center justify-center h-[60vh] gap-2 text-center px-4">
        <p className="text-yt-text font-medium">Your feed is empty</p>
        <p className="text-yt-text-muted text-sm max-w-sm">
          Subscribe to channels and watch a few videos to build your personal feed.
          In the meantime, check out{' '}
          <Link href="/trending" className="text-blue-400 hover:underline">Trending</Link>.
        </p>
      </div>
    )
  }

  return (
    <div className="px-4 py-6 max-w-[1800px] mx-auto">
      <VideoGrid initialVideos={videos} />
    </div>
  )
}

// Alternate between subscription uploads and algorithm picks so both are
// represented near the top, dropping duplicates by video id.
function interleave(a: Video[], b: Video[]): Video[] {
  const out: Video[] = []
  const seen = new Set<string>()
  const max = Math.max(a.length, b.length)
  for (let i = 0; i < max; i++) {
    for (const v of [a[i], b[i]]) {
      if (v && !seen.has(v.videoId)) {
        seen.add(v.videoId)
        out.push(v)
      }
    }
  }
  return out
}
