import { search } from '@/lib/server-api'
import { TVNav } from '@/components/tv/TVNav'
import { TVSearchInput } from '@/components/tv/TVSearchInput'
import { TVCard } from '@/components/tv/TVCard'
import type { Video } from '@/lib/types'

interface Props {
  searchParams: Promise<{ q?: string }>
}

export const revalidate = 0

export default async function TVSearchPage({ searchParams }: Props) {
  const { q: rawQ } = await searchParams
  const q = rawQ?.trim() ?? ''

  let videos: Video[] = []
  if (q) {
    const results = await search(q, { type: 'video' })
    videos = results.filter(r => r.type === 'video').slice(0, 20) as unknown as Video[]
  }

  return (
    <>
      <TVNav showBack title={q ? `"${q}"` : undefined} />

      <div className="pt-36 pb-16 px-16">
        {/* Row 0 = TVNav; row 1 = search button; row 2+ = results */}
        <div data-tv-row={1}>
          <TVSearchInput initialQuery={q} />
        </div>

        {q && videos.length === 0 && (
          <p className="text-white/40 text-2xl text-center mt-20">No results for "{q}"</p>
        )}

        {videos.length > 0 && (
          <div
            data-tv-row={2}
            className="grid grid-cols-4 gap-6"
          >
            {videos.map(video => (
              <TVCard key={video.videoId} video={video as any} />
            ))}
          </div>
        )}
      </div>
    </>
  )
}
