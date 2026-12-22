'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { VideoCard } from '@/components/ui/VideoCard'
import { cn } from '@/lib/utils'
import type { Video } from '@/lib/types'

type Sort = 'latest' | 'popular' | 'oldest'

const SORTS: { key: Sort; label: string }[] = [
  { key: 'latest', label: 'Latest' },
  { key: 'popular', label: 'Popular' },
  { key: 'oldest', label: 'Oldest' },
]

// Append `next` to `prev`, dropping any videoIds already present. The system
// playlists the backend serves can overlap by ~100 items between consecutive
// pages, which would otherwise yield duplicate cards (and React key clashes).
function dedupeById(prev: Video[], next: Video[]): Video[] {
  const seen = new Set(prev.map(v => v.videoId))
  return [...prev, ...next.filter(v => !seen.has(v.videoId))]
}

// Grid of the channel's *entire* upload history, pulled page-by-page from the
// system-playlist-backed API. The sort chips reorder by re-sourcing (latest /
// popular / oldest are distinct YouTube playlists), resetting to page 1.
export function ChannelVideos({ channelId, authorAvatar }: { channelId: string; authorAvatar?: string }) {
  const [sort, setSort] = useState<Sort>('latest')
  const [videos, setVideos] = useState<Video[]>([])
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(true)
  const [loading, setLoading] = useState(false)
  const sentinel = useRef<HTMLDivElement>(null)

  // Tracks the active request so a sort change mid-fetch discards stale results.
  const reqRef = useRef(0)

  const loadPage = useCallback(
    async (nextPage: number, currentSort: Sort, reset: boolean) => {
      const token = ++reqRef.current
      setLoading(true)
      try {
        const res = await fetch(`/api/channels/${channelId}/videos?sort=${currentSort}&page=${nextPage}`)
        const data: { videos: Video[]; hasMore: boolean } = await res.json()
        if (token !== reqRef.current) return // superseded by a newer request
        setVideos(prev => (reset ? data.videos : dedupeById(prev, data.videos)))
        setHasMore(Boolean(data.hasMore))
        setPage(nextPage)
      } catch {
        if (token === reqRef.current) setHasMore(false)
      } finally {
        if (token === reqRef.current) setLoading(false)
      }
    },
    [channelId],
  )

  // Initial load + reload whenever the sort changes.
  useEffect(() => {
    setVideos([])
    setHasMore(true)
    loadPage(1, sort, true)
  }, [sort, loadPage])

  // Infinite scroll: fetch the next page when the sentinel scrolls into view.
  useEffect(() => {
    const el = sentinel.current
    if (!el) return
    const io = new IntersectionObserver(
      entries => {
        if (entries[0].isIntersecting && hasMore && !loading) loadPage(page + 1, sort, false)
      },
      { rootMargin: '600px' },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [page, sort, hasMore, loading, loadPage])

  return (
    <div>
      <div className="mb-6 flex gap-2">
        {SORTS.map(s => (
          <button
            key={s.key}
            onClick={() => setSort(s.key)}
            className={cn(
              'rounded-lg px-3 py-1.5 text-sm font-medium transition-colors',
              sort === s.key
                ? 'bg-yt-text text-yt-bg'
                : 'bg-yt-bg-hover text-yt-text hover:bg-yt-bg-card',
            )}
          >
            {s.label}
          </button>
        ))}
      </div>

      {videos.length === 0 && !loading && (
        <p className="py-12 text-center text-yt-text-muted">No videos found.</p>
      )}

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
