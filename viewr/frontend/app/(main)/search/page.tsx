import { search } from '@/lib/server-api'
import { VideoCard } from '@/components/ui/VideoCard'
import { MobileSearchBar } from '@/components/layout/MobileSearchBar'
import type { Video } from '@/lib/types'
import { Search } from 'lucide-react'

interface Props {
  searchParams: Promise<{ q?: string }>
}

export default async function SearchPage({ searchParams }: Props) {
  const { q: rawQ } = await searchParams
  const q = rawQ?.trim() ?? ''

  let videos: Video[] = []
  if (q) {
    const results = await search(q, { type: 'video', sort_by: 'relevance' })
    videos = results.filter(r => r.type === 'video') as unknown as Video[]
  }

  return (
    <div className="px-4 sm:px-6 py-4 max-w-4xl">
      {/* Mobile search input — hidden on desktop where Topbar handles it */}
      <MobileSearchBar initialQuery={q} />

      {!q && (
        <div className="flex flex-col items-center justify-center h-72 text-yt-text-muted gap-3">
          <Search size={48} strokeWidth={1} />
          <p className="text-base">Search for videos and channels</p>
        </div>
      )}

      {q && (
        <>
          <p className="text-yt-text-muted text-sm mb-4 hidden sm:block">
            {videos.length} results for <span className="text-yt-text font-medium">"{q}"</span>
          </p>
          <div className="flex flex-col gap-3">
            {videos.map(video => (
              <VideoCard key={video.videoId} video={video as any} layout="list" />
            ))}
          </div>
          {!videos.length && (
            <div className="text-center text-yt-text-muted py-16">
              <p className="text-base">No results for "{q}"</p>
              <p className="text-sm mt-1">Try different keywords</p>
            </div>
          )}
        </>
      )}
    </div>
  )
}
