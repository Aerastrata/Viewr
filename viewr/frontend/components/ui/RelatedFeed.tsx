'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { VideoCard } from './VideoCard'
import type { Video } from '@/lib/types'

interface Props {
  // Server-rendered first page: the current video's related videos woven with a
  // few general picks.
  initialVideos: Video[]
  // The video being watched — anchors every "load more" so suggestions stay
  // about this video rather than drifting into the generic home feed.
  seedId: string
}

// Over-fetch ids so that, after dropping ones already shown, we can still fill a
// useful batch of new suggestions.
const FETCH_LIMIT = 40
const BATCH_SIZE = 15

// Ask the seeded recommender for the next set of ids (excluding what's already
// shown), then resolve them to full video metadata. Returns null on failure and
// [] when the recommender is exhausted / not personalised.
async function fetchBatch(seedId: string, exclude: Set<string>): Promise<Video[] | null> {
  const url = new URL('/api/recommendations', window.location.origin)
  url.searchParams.set('limit', String(FETCH_LIMIT))
  url.searchParams.set('seed', seedId)
  if (exclude.size) url.searchParams.set('exclude', Array.from(exclude).join(','))

  const recRes = await fetch(url.toString())
  if (!recRes.ok) return null
  const { video_ids, source } = (await recRes.json()) as { video_ids: string[]; source?: string }
  // Trending isn't anchored to this video — don't pad "up next" with it.
  if (source === 'trending') return null

  const ids = video_ids.filter(id => id !== seedId && !exclude.has(id)).slice(0, BATCH_SIZE)
  if (!ids.length) return []

  const metaResults = await Promise.allSettled(
    ids.map(id =>
      fetch(`/api/yt/videos/${id}`).then(r => {
        if (!r.ok) throw new Error('not ok')
        return r.json() as Promise<Video>
      }),
    ),
  )
  return metaResults
    .filter((r): r is PromiseFulfilledResult<Video> => r.status === 'fulfilled')
    .map(r => r.value)
}

export function RelatedFeed({ initialVideos, seedId }: Props) {
  const [videos, setVideos] = useState<Video[]>(initialVideos)
  const [exhausted, setExhausted] = useState(false)
  const [loading, setLoading] = useState(false)
  const sentinelRef = useRef<HTMLDivElement>(null)
  const videosRef = useRef(videos)
  videosRef.current = videos
  const loadingRef = useRef(false)

  const loadMore = useCallback(async () => {
    if (loadingRef.current || exhausted) return
    loadingRef.current = true
    setLoading(true)
    try {
      const exclude = new Set(videosRef.current.map(v => v.videoId))
      exclude.add(seedId)
      const next = await fetchBatch(seedId, exclude)
      if (!next || !next.length) {
        setExhausted(true)
        return
      }
      setVideos(prev => {
        const seen = new Set(prev.map(v => v.videoId))
        const merged = [...prev, ...next.filter(v => !seen.has(v.videoId))]
        return merged
      })
    } finally {
      loadingRef.current = false
      setLoading(false)
    }
  }, [exhausted, seedId])

  // Auto-load the next batch as the sentinel scrolls into view.
  useEffect(() => {
    const el = sentinelRef.current
    if (!el || exhausted) return
    const observer = new IntersectionObserver(
      entries => {
        if (entries[0].isIntersecting) loadMore()
      },
      { rootMargin: '600px' },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [loadMore, exhausted])

  return (
    <div className="flex flex-col gap-2">
      {videos.map(video => (
        <VideoCard key={video.videoId} video={video} layout="list" />
      ))}
      {!exhausted && (
        <div ref={sentinelRef} className="flex justify-center py-4 h-10">
          {loading && <Loader2 size={20} className="animate-spin text-yt-text-muted" />}
        </div>
      )}
    </div>
  )
}
