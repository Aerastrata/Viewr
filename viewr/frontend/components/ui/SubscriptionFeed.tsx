'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { VideoCard } from './VideoCard'
import type { Video } from '@/lib/types'

interface Props {
  initialVideos: Video[]
}

// Continuously load the ranked subscription feed page-by-page as the user scrolls,
// mirroring the home grid's batch system: the server renders page 1, then each
// scroll pulls the next page from /api/subscriptions/feed (the next upload page
// from every subscribed channel) until the channels run out. Loaded videos stay
// in state so scrolling up never refetches.
const MAX_PAGE = 25

export function SubscriptionFeed({ initialVideos }: Props) {
  const [videos, setVideos] = useState<Video[]>(initialVideos)
  const [exhausted, setExhausted] = useState(initialVideos.length === 0)
  const [loading, setLoading] = useState(false)
  const sentinelRef = useRef<HTMLDivElement>(null)
  const videosRef = useRef(videos)
  videosRef.current = videos
  const loadingRef = useRef(false)
  // Next page to request (page 1 was server-rendered into initialVideos).
  const pageRef = useRef(1)

  const loadMore = useCallback(async () => {
    if (loadingRef.current || exhausted) return
    if (pageRef.current >= MAX_PAGE) { setExhausted(true); return }
    loadingRef.current = true
    setLoading(true)
    try {
      const nextPage = pageRef.current + 1
      const url = new URL('/api/subscriptions/feed', window.location.origin)
      url.searchParams.set('page', String(nextPage))
      const res = await fetch(url.toString())
      if (!res.ok) { setExhausted(true); return }
      const { videos: batch } = (await res.json()) as { videos: Video[] }
      pageRef.current = nextPage
      if (!batch.length) { setExhausted(true); return }
      // Drop anything already on screen (channels overlap pages as they shorten).
      const have = new Set(videosRef.current.map(v => v.videoId))
      const fresh = batch.filter(v => !have.has(v.videoId))
      if (fresh.length) setVideos(prev => [...prev, ...fresh])
    } finally {
      loadingRef.current = false
      setLoading(false)
    }
  }, [exhausted])

  useEffect(() => {
    const el = sentinelRef.current
    if (!el || exhausted) return
    const observer = new IntersectionObserver(
      entries => { if (entries[0].isIntersecting) loadMore() },
      { rootMargin: '600px' },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [loadMore, exhausted])

  return (
    <div>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
        {videos.map(v => (
          <VideoCard key={v.videoId} video={v} layout="grid" />
        ))}
      </div>

      {!exhausted && (
        <div ref={sentinelRef} className="flex justify-center mt-10 h-10">
          {loading && <Loader2 size={20} className="animate-spin text-yt-text-muted" />}
        </div>
      )}
    </div>
  )
}
