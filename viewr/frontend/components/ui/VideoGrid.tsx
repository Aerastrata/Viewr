'use client'

import { Fragment, useCallback, useEffect, useRef, useState } from 'react'
import { VideoCard } from './VideoCard'
import { ShortsShelf, reshuffleShorts } from './ShortsShelf'
import type { Video } from '@/lib/types'
import { cardToVideo, type RecCard } from '@/lib/rec-card'
import { cn } from '@/lib/utils'
import { Loader2, RefreshCw } from 'lucide-react'

interface Props {
  initialVideos: Video[]
}

// Browser-scoped memory of recently-shown feed ids, read server-side by the home
// page and sent as the rec engine's `exclude` so the first feed skips repeats.
export const RECENT_FEED_COOKIE = 'recent_feed_ids'
const RECENT_FEED_CAP = 100

function readRecentFeed(): string[] {
  if (typeof document === 'undefined') return []
  const m = document.cookie.match(new RegExp(`(?:^|;\\s*)${RECENT_FEED_COOKIE}=([^;]*)`))
  return m ? decodeURIComponent(m[1]).split(',').filter(Boolean) : []
}

/** Remember just-shown ids (newest first), de-duped and capped, for next load. */
function rememberShown(ids: string[]) {
  if (typeof document === 'undefined' || !ids.length) return
  const merged = Array.from(new Set([...ids, ...readRecentFeed()])).slice(0, RECENT_FEED_CAP)
  document.cookie =
    `${RECENT_FEED_COOKIE}=${encodeURIComponent(merged.join(','))}; path=/; max-age=${60 * 60 * 24 * 30}; samesite=lax`
}

// Lazy-load the home feed in batches: 25 videos per load, up to a cap of 500
// total. Loaded videos stay in component state (cache) so scrolling back up
// never refetches, and we never hold more than 500 at once.
const BATCH_SIZE = 25
const MAX_VIDEOS = 500
// Shorts get their own shelf woven into the feed by ROW: the first appears 5
// rows down from the top, then one every 15 rows after that. Each shelf draws a
// different slice of the Shorts pool. Row→card-index depends on the responsive
// column count, computed at runtime (see useColumns).
const SHELF_FIRST_ROW = 5
const SHELF_EVERY_ROWS = 15
// One shelf row holds at most 6 shorts (the xl column count of the shelf grid),
// so each shelf draws a fresh, non-overlapping slice of the Shorts pool.
const SHELF_COUNT = 6

// Mirror the grid's Tailwind breakpoints (1 / sm:2 / lg:3 / xl:4) so we can map
// a card index to its row and know where a full-width shelf lands.
function useColumns(): number {
  const [cols, setCols] = useState(4)
  useEffect(() => {
    const compute = () => {
      const w = window.innerWidth
      setCols(w >= 1280 ? 4 : w >= 1024 ? 3 : w >= 640 ? 2 : 1)
    }
    compute()
    window.addEventListener('resize', compute)
    return () => window.removeEventListener('resize', compute)
  }, [])
  return cols
}
// Over-fetch ids so that, after dropping ones already on screen, we can still
// fill a full batch of 25 new videos.
const REC_FETCH_LIMIT = 60

// Ask the rec engine for a fresh set of personalized ids, then resolve up to
// `take` of them (excluding any in `exclude`) to full video metadata. When
// `tag` is set it's forwarded as a hard filter so the feed only shows that tag.
async function fetchBatch(exclude: Set<string>, take: number, tag = ''): Promise<Video[] | null> {
  const url = new URL('/api/recommendations', window.location.origin)
  url.searchParams.set('limit', String(REC_FETCH_LIMIT))
  // Tell the backend what we're already showing so it returns fresh neighbours.
  if (exclude.size) url.searchParams.set('exclude', Array.from(exclude).join(','))
  if (tag) url.searchParams.set('tag', tag)
  const recRes = await fetch(url.toString())
  if (!recRes.ok) return null
  const { video_ids, source, cards } = await recRes.json() as {
    video_ids: string[]
    source?: string
    cards?: (RecCard | null)[]
  }
  // Trending isn't personalized — it has no place on the home feed.
  if (source === 'trending') return null

  // Keep each id paired with its render-ready card through the exclude/slice.
  const picks = video_ids
    .map((id, i) => ({ id, card: cards?.[i] ?? null }))
    .filter(p => !exclude.has(p.id))
    .slice(0, take)
  if (!picks.length) return []

  // Paint straight from cards; only ids without a backfilled card pay a fetch.
  const byId = new Map<string, Video>()
  const missing: string[] = []
  for (const p of picks) {
    if (p.card && p.card.title) byId.set(p.id, cardToVideo(p.card))
    else missing.push(p.id)
  }
  if (missing.length) {
    const metaResults = await Promise.allSettled(
      missing.map(id =>
        fetch(`/api/yt/videos/${id}`).then(r => {
          if (!r.ok) throw new Error('not ok')
          return r.json() as Promise<Video>
        }),
      ),
    )
    metaResults.forEach((r, i) => {
      if (r.status === 'fulfilled') byId.set(missing[i], r.value)
    })
  }
  // Preserve the rec engine's ordering.
  return picks.map(p => byId.get(p.id)).filter((v): v is Video => v != null)
}

export function VideoGrid({ initialVideos }: Props) {
  const [videos, setVideos] = useState<Video[]>(initialVideos)
  const [exhausted, setExhausted] = useState(false)
  const [loading, setLoading] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  // Active chip ('' = All / personalized feed). Mirrored into a ref so loadMore
  // and refresh keep filtering by the current tag without re-creating callbacks.
  const [activeTag, setActiveTag] = useState('')
  const activeTagRef = useRef(activeTag)
  activeTagRef.current = activeTag
  const sentinelRef = useRef<HTMLDivElement>(null)
  // Bumped on refresh so the Shorts shelves re-window a freshly shuffled pool.
  const [shortsGen, setShortsGen] = useState(0)
  // Keep the latest videos in a ref so loadMore stays stable for the observer.
  const videosRef = useRef(videos)
  videosRef.current = videos
  const loadingRef = useRef(false)

  // Persist whatever's on screen so the next page load can exclude it.
  useEffect(() => {
    rememberShown(videos.map(v => v.videoId))
  }, [videos])

  const loadMore = useCallback(async () => {
    if (loadingRef.current || exhausted) return
    // Hard cap: never hold more than 200 videos on the home screen.
    if (videosRef.current.length >= MAX_VIDEOS) { setExhausted(true); return }
    loadingRef.current = true
    setLoading(true)
    try {
      const existingIds = new Set(videosRef.current.map(v => v.videoId))
      const room = MAX_VIDEOS - videosRef.current.length
      const newVideos = await fetchBatch(existingIds, Math.min(BATCH_SIZE, room), activeTagRef.current)
      if (!newVideos || !newVideos.length) { setExhausted(true); return }
      setVideos(prev => {
        const next = [...prev, ...newVideos]
        if (next.length >= MAX_VIDEOS) setExhausted(true)
        return next
      })
    } finally {
      loadingRef.current = false
      setLoading(false)
    }
  }, [exhausted])

  // Refresh: pull a fresh first batch of recommendations, replacing the feed so
  // new picks surface, and reset scroll/exhaustion so lazy-loading starts over.
  const refresh = useCallback(async () => {
    if (loadingRef.current || refreshing) return
    setRefreshing(true)
    loadingRef.current = true
    try {
      // Exclude what's currently shown so refresh pulls fresh picks.
      const shown = new Set(videosRef.current.map(v => v.videoId))
      const fresh = await fetchBatch(shown, BATCH_SIZE, activeTagRef.current)
      if (fresh && fresh.length) {
        setVideos(fresh)
        setExhausted(false)
        // Re-roll the Shorts shelves too, so refresh varies them as well.
        reshuffleShorts()
        setShortsGen(g => g + 1)
        window.scrollTo({ top: 0, behavior: 'smooth' })
      }
    } finally {
      loadingRef.current = false
      setRefreshing(false)
    }
  }, [refreshing])

  // Tap a chip: switch the active tag and replace the feed with a fresh, tag-
  // filtered batch. Tapping the already-active chip is a no-op.
  const selectTag = useCallback(async (tag: string) => {
    if (loadingRef.current || tag === activeTagRef.current) return
    setActiveTag(tag)
    activeTagRef.current = tag
    loadingRef.current = true
    setLoading(true)
    try {
      const fresh = await fetchBatch(new Set(), BATCH_SIZE, tag)
      setVideos(fresh ?? [])
      setExhausted(!fresh || !fresh.length)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } finally {
      loadingRef.current = false
      setLoading(false)
    }
  }, [])

  // Drop a card the moment the user sends negative feedback on it.
  const hideVideo = useCallback((id: string) => {
    setVideos(prev => prev.filter(v => v.videoId !== id))
  }, [])

  const columns = useColumns()

  // Auto-load the next batch as the sentinel scrolls into view.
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
      <div className="flex items-center gap-3 mb-4">
        <ChipBar active={activeTag} onSelect={selectTag} />
        <button
          onClick={refresh}
          disabled={refreshing}
          className="flex items-center gap-2 px-4 py-2 rounded-full border border-yt-border text-yt-text text-sm font-medium hover:bg-yt-bg-hover disabled:opacity-50 transition-colors flex-shrink-0"
        >
          <RefreshCw size={16} className={refreshing ? 'animate-spin' : undefined} />
          {refreshing ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-8">
        {videos.map((video, i) => {
          // A full-width shelf lands at the start of row 5, then every 15 rows.
          // Those rows begin at card index columns*(5 + 15*slot).
          const firstIdx = columns * SHELF_FIRST_ROW
          const rel = i - firstIdx
          const stride = columns * SHELF_EVERY_ROWS
          const slot = i >= firstIdx && rel % stride === 0 ? rel / stride : -1
          return (
            <Fragment key={video.videoId}>
              {slot !== -1 && (
                <div className="col-span-full">
                  <ShortsShelf offset={slot * SHELF_COUNT} count={SHELF_COUNT} gen={shortsGen} />
                </div>
              )}
              <VideoCard video={video} layout="grid" showFeedback onHide={hideVideo} />
            </Fragment>
          )
        })}
      </div>

      {!exhausted && (
        <div ref={sentinelRef} className="flex justify-center mt-10 h-10">
          {loading && <Loader2 size={20} className="animate-spin text-yt-text-muted" />}
        </div>
      )}
    </div>
  )
}

// Horizontally-scrolling YouTube-style chip bar. The first chip is always "All"
// (clears the tag filter); the rest come from /api/chips — the profile's most-
// watched tags first, then the global baseline. Hidden entirely when the tag
// system is off (backend returns no chips), so it never shows an empty rail.
function ChipBar({ active, onSelect }: { active: string; onSelect: (tag: string) => void }) {
  const [chips, setChips] = useState<string[]>([])

  useEffect(() => {
    let alive = true
    fetch('/api/chips')
      .then(r => (r.ok ? r.json() : { chips: [] }))
      .then((d: { chips?: string[] }) => { if (alive) setChips(d.chips ?? []) })
      .catch(() => {})
    return () => { alive = false }
  }, [])

  if (!chips.length) return null

  const items = ['', ...chips]
  return (
    <div className="flex gap-2 overflow-x-auto no-scrollbar flex-1 min-w-0">
      {items.map(tag => {
        const selected = tag === active
        return (
          <button
            key={tag || '__all__'}
            onClick={() => onSelect(tag)}
            className={cn(
              'flex-shrink-0 px-3 py-1.5 rounded-lg text-sm font-medium capitalize transition-colors',
              selected
                ? 'bg-yt-text text-yt-bg'
                : 'bg-yt-bg-card text-yt-text hover:bg-yt-bg-hover',
            )}
          >
            {tag || 'All'}
          </button>
        )
      })}
    </div>
  )
}
