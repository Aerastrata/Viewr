import { TVCard } from './TVCard'
import type { Video } from '@/lib/types'

interface Props {
  title: string
  videos: Video[]
  rowIndex: number
}

export function TVRow({ title, videos, rowIndex }: Props) {
  if (!videos.length) return null

  return (
    <section className="mb-10">
      <h2 className="text-white/80 text-2xl font-semibold mb-4 px-16">{title}</h2>
      <div
        data-tv-row={rowIndex}
        className="flex gap-5 overflow-x-auto px-16 pb-4 scrollbar-none scroll-smooth"
        style={{ scrollbarWidth: 'none' }}
      >
        {videos.map(video => (
          <TVCard key={video.videoId} video={video} />
        ))}
      </div>
    </section>
  )
}
