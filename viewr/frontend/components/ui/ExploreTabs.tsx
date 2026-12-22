'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { VideoCard } from './VideoCard'
import { cn } from '@/lib/utils'
import type { Video } from '@/lib/types'

// Explore categories. 'trending' is Piped's region-wide trending feed (single
// page); the rest are search-backed and paginate, so they lazy-load like the
// home and subscription grids.
const CATEGORIES = [
  { id: 'trending', label: 'Trending' },
  { id: 'music', label: 'Music' },
  { id: 'movies', label: 'Movies & TV' },
  { id: 'gaming', label: 'Gaming' },
  { id: 'news', label: 'News' },
  { id: 'sport', label: 'Sport' },
  { id: 'learning', label: 'Learning' },
  { id: 'fashion', label: 'Fashion & beauty' },
  { id: 'podcasts', label: 'Podcasts' },
  { id: 'tech', label: 'Tech' },
] as const

// Never page past this many requests, mirroring the home/subscription caps.
const MAX_PAGE = 25

// One tab's loaded state, cached so re-selecting a tab is instant and resumes
// where it left off rather than refetching from page 1.
interface TabState {
  videos: Video[]
  page: number
  exhausted: boolean
}

export function ExploreTabs({ initial }: { initial: Video[] }) {
  const [tab, setTab] = useState<string>('trending')
  const [, force] = useState(0)
  const rerender = useCallback(() => force(n => n + 1), [])
  // Per-tab cache. Trending starts pre-filled from the server render (its page 1
  // is the /trending feed); deeper pages load from the search fallback, so it's
  // not exhausted.
  const tabs = useRef<Record<string, TabState>>({
    trending: { videos: initial, page: 1, exhausted: false },
  })
  const [loading, setLoading] = useState(false)
  const loadingRef = useRef(false)
  const tabRef = useRef(tab)
  tabRef.current = tab
  const sentinelRef = useRef<HTMLDivElement>(null)

  const current = tabs.current[tab] ?? { videos: [], page: 0, exhausted: false }

  // Fetch the next page for a category and append (dedup) into its cache.
  const loadMore = useCallback(async (category: string) => {
    if (loadingRef.current) return
    const state = tabs.current[category] ?? { videos: [], page: 0, exhausted: false }
    tabs.current[category] = state
    if (state.exhausted) return
    if (state.page >= MAX_PAGE) { state.exhausted = true; rerender(); return }
    loadingRef.current = true
    setLoading(true)
    try {
      const nextPage = state.page + 1
      const url = new URL('/api/explore/feed', window.location.origin)
      url.searchParams.set('category', category)
      url.searchParams.set('page', String(nextPage))
      const res = await fetch(url.toString())
      if (!res.ok) { state.exhausted = true; return }
      const { videos: batch, hasMore } = await res.json() as { videos: Video[]; hasMore: boolean }
      state.page = nextPage
      const have = new Set(state.videos.map(v => v.videoId))
      const fresh = batch.filter(v => !have.has(v.videoId))
      state.videos = [...state.videos, ...fresh]
      if (!hasMore || !batch.length) state.exhausted = true
    } finally {
      loadingRef.current = false
      setLoading(false)
      rerender()
    }
  }, [rerender])

  // Switch tabs. If the target has never loaded, kick off its first page.
  const select = useCallback((category: string) => {
    setTab(category)
    if (!tabs.current[category]) loadMore(category)
  }, [loadMore])

  // Auto-load the next page of the active tab as the sentinel scrolls in.
  useEffect(() => {
    const el = sentinelRef.current
    if (!el || current.exhausted) return
    const observer = new IntersectionObserver(
      entries => { if (entries[0].isIntersecting) loadMore(tabRef.current) },
      { rootMargin: '600px' },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [loadMore, current.exhausted, tab])

  return (
    <div>
      <div className="flex gap-2 mb-6 overflow-x-auto">
        {CATEGORIES.map(c => (
          <button
            key={c.id}
            onClick={() => select(c.id)}
            className={cn(
              'px-4 py-2.5 text-sm font-medium transition-colors whitespace-nowrap',
              tab === c.id
                ? 'text-yt-text border-b-2 border-yt-text'
                : 'text-yt-text-muted hover:text-yt-text',
            )}
          >
            {c.label}
          </button>
        ))}
      </div>

      {current.videos.length ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-8">
          {current.videos.map(v => (
            <VideoCard key={v.videoId} video={v} layout="grid" />
          ))}
        </div>
      ) : loading ? null : (
        <p className="text-yt-text-muted text-sm py-20 text-center">
          Nothing here right now.
        </p>
      )}

      {!current.exhausted && (
        <div ref={sentinelRef} className="flex justify-center mt-10 h-10">
          {loading && <Loader2 size={20} className="animate-spin text-yt-text-muted" />}
        </div>
      )}
    </div>
  )
}
