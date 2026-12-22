import { getExploreFeed } from '@/lib/server-api'
import { ExploreTabs } from '@/components/ui/ExploreTabs'
import type { Video } from '@/lib/types'

export const revalidate = 0

export default async function ExplorePage() {
  let initial: Video[] = []
  try {
    initial = (await getExploreFeed('trending')).videos
  } catch {
    initial = []
  }

  return (
    <div className="px-4 sm:px-8 py-6 max-w-[1800px] mx-auto">
      <h1 className="text-yt-text text-2xl font-semibold mb-4">Explore</h1>
      <ExploreTabs initial={initial} />
    </div>
  )
}
