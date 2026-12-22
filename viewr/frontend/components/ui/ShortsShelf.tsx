'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { Play } from 'lucide-react'
import { toImageProxy, formatViewsShort } from '@/lib/utils'
import type { ShortItem } from '@/lib/types'

// A Shorts shelf for the home feed. Shorts get their own shelf rather than being
// mixed into the grid; the home page injects this near the top and again
// periodically as the user scrolls. Each card opens the dedicated vertical
// player at /shorts/<id>.
//
// Layout: a single, non-scrolling row whose outer edges line up with the video
// grid above it (first short under the first video, last short flush with the
// last video in the row). Viewr's cards are smaller than YouTube's, so the
// shelf packs more, smaller shorts per row than the 1/2/3/4 video grid. Extra
// cards past the current breakpoint's column count are hidden so the row never
// wraps or scrolls.

// Shared across shelf instances so the home page renders several shelves without
// each one firing its own /api/shorts request.
let cache: ShortItem[] | null = null
let inflight: Promise<ShortItem[]> | null = null

// The backend returns the same Shorts deterministically, so shuffle the pool
// client-side to vary which clips lead — both on load and on refresh — instead
// of showing the identical set every time.
function shuffle(items: ShortItem[]): ShortItem[] {
  const a = [...items]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

function fetchShorts(): Promise<ShortItem[]> {
  if (cache) return Promise.resolve(cache)
  if (!inflight) {
    inflight = fetch('/api/shorts?limit=30')
      .then(r => (r.ok ? r.json() : { shorts: [] }))
      .then((d: { shorts?: ShortItem[] }) => {
        cache = shuffle((d.shorts ?? []).filter(s => s.videoId))
        return cache
      })
      .catch(() => {
        cache = []
        return cache
      })
  }
  return inflight
}

/** Re-roll the shown order on refresh, reusing the cached pool (no refetch). */
export function reshuffleShorts() {
  if (cache?.length) cache = shuffle(cache)
}

// Warm the browser cache for a short's DASH manifest before the user opens it,
// so a not-yet-loaded short opens fast instead of paying the cold ~2-6s Piped
// extraction at click time. The dash route sends a private max-age so this fetch
// is reused when the player mounts. Deduped, fire-and-forget.
const prefetched = new Set<string>()
function prefetchManifest(id: string) {
  if (prefetched.has(id)) return
  prefetched.add(id)
  fetch(`/api/dash/${id}`).catch(() => {})
}

// The most columns we ever show (xl). Cards past the active breakpoint's column
// count are hidden, so the row always fills exactly and never wraps.
const MAX_COLS = 6

// Per-card responsive visibility: card i appears only once the grid has at least
// i+1 columns. base=3, sm=4, lg=5, xl=6.
const VISIBILITY = ['', '', '', 'hidden sm:block', 'hidden lg:block', 'hidden xl:block']

interface Props {
  // Window of the shared Shorts pool to show in this shelf, so successive
  // shelves on the page don't all repeat the same clips.
  offset?: number
  count?: number
  // Bumped by the feed's Refresh button to re-window the freshly shuffled pool.
  gen?: number
}

export function ShortsShelf({ offset = 0, count = MAX_COLS, gen = 0 }: Props) {
  const [shorts, setShorts] = useState<ShortItem[]>([])

  useEffect(() => {
    let alive = true
    fetchShorts().then(all => {
      if (!alive || !all.length) return
      // Wrap around the pool so later shelves still fill even past its end.
      const window: ShortItem[] = []
      for (let i = 0; i < count && i < all.length; i++) {
        window.push(all[(offset + i) % all.length])
      }
      setShorts(window)
    })
    return () => { alive = false }
  }, [offset, count, gen])

  if (!shorts.length) return null

  return (
    <section className="my-2">
      <div className="flex items-center gap-2 mb-3">
        <span className="flex items-center justify-center w-6 h-6 rounded-full bg-red-600">
          <Play size={14} className="text-white translate-x-px" fill="currentColor" />
        </span>
        <h2 className="text-yt-text font-semibold">Shorts</h2>
      </div>
      <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-x-4">
        {shorts.map((s, i) => (
          <Link
            key={s.videoId}
            href={`/shorts/${s.videoId}`}
            onMouseEnter={() => prefetchManifest(s.videoId)}
            onTouchStart={() => prefetchManifest(s.videoId)}
            className={`group ${VISIBILITY[i] ?? ''}`}
          >
            <div className="relative w-full aspect-[9/16] rounded-xl overflow-hidden bg-yt-bg-card">
              <Image
                src={toImageProxy(s.thumbnail)}
                alt={s.title}
                fill
                className="object-cover transition-transform duration-200 group-hover:scale-105"
                sizes="(min-width: 1280px) 16vw, (min-width: 1024px) 20vw, (min-width: 640px) 25vw, 33vw"
              />
            </div>
            <p className="text-yt-text text-sm font-medium line-clamp-2 mt-2 leading-snug">{s.title}</p>
            {s.views != null && (
              <p className="text-yt-text-muted text-xs mt-0.5">{formatViewsShort(s.views)} views</p>
            )}
          </Link>
        ))}
      </div>
    </section>
  )
}
