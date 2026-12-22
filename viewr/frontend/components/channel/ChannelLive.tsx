'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { VideoCard } from '@/components/ui/VideoCard'
import type { Video } from '@/lib/types'

interface Props {
  channelId: string
  initialVideos: Video[]
  initialHasMore: boolean
  authorAvatar?: string
}

// Grid of the channel's live streams. The first page is seeded server-side with
// any active broadcast floated to the front, so the stream they're running right
// now is the first card. Older streams page in via infinite scroll.
export function ChannelLive({ channelId, initialVideos, initialHasMore, authorAvatar }: Props) {
  const [videos, setVideos] = useState<Video[]>(initialVideos)
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(initialHasMore)
  const [loading, setLoading] = useState(false)
  const sentinel = useRef<HTMLDivElement>(null)

  const loadMore = useCallback(async () => {
    setLoading(true)
    try {
      const next = page + 1
      const res = await fetch(`/api/channels/${channelId}/live?page=${next}`)
      const data: { videos: Video[]; hasMore: boolean } = await res.json()
      // Consecutive system-playlist pages can overlap, so drop dupes on append.
      setVideos(prev => {
        const seen = new Set(prev.map(v => v.videoId))
        return [...prev, ...data.videos.filter(v => !seen.has(v.videoId))]
      })
      setHasMore(Boolean(data.hasMore))
      setPage(next)
    } catch {
      setHasMore(false)
    } finally {
      setLoading(false)
    }
  }, [channelId, page])

  useEffect(() => {
    const el = sentinel.current
    if (!el) return
    const io = new IntersectionObserver(
      entries => {
        if (entries[0].isIntersecting && hasMore && !loading) loadMore()
      },
      { rootMargin: '600px' },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [hasMore, loading, loadMore])

  if (!videos.length) {
    return <p className="py-12 text-center text-yt-text-muted">This channel has no live streams.</p>
  }

  return (
    <div>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
        {videos.map(v => (
          <VideoCard key={v.videoId} video={v} layout="grid" authorAvatar={authorAvatar} />
        ))}
      </div>
      {loading && <p className="py-8 text-center text-yt-text-muted">Loading…</p>}
      <div ref={sentinel} className="h-px" />
    </div>
  )
}
