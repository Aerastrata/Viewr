import { getHomeFeed, getTrending } from '@/lib/server-api'
import { TVNav } from '@/components/tv/TVNav'
import { TVRow } from '@/components/tv/TVRow'

export const revalidate = 0

export default async function TVHomePage() {
  const [feed, trending] = await Promise.allSettled([
    getHomeFeed(16),
    getTrending(),
  ])

  const recommended = feed.status === 'fulfilled' ? feed.value.videos : []
  const trendingVideos = trending.status === 'fulfilled' ? trending.value.slice(0, 16) : []

  // Deduplicate trending (remove any IDs already in recommended)
  const recIds = new Set(recommended.map(v => v.videoId))
  const uniqueTrending = trendingVideos.filter(v => !recIds.has(v.videoId))

  return (
    <>
      <TVNav />

      <div className="pt-36 pb-16">
        {recommended.length > 0 && (
          <TVRow title="Recommended" videos={recommended} rowIndex={1} />
        )}
        {uniqueTrending.length > 0 && (
          <TVRow title="Trending" videos={uniqueTrending} rowIndex={2} />
        )}
        {!recommended.length && !uniqueTrending.length && (
          <div className="flex items-center justify-center h-64 text-white/40 text-2xl">
            Unable to load videos
          </div>
        )}
      </div>
    </>
  )
}
