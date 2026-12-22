'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import type videojs from 'video.js'
import { Volume2, VolumeX, Play, ThumbsUp, ThumbsDown, MessageCircle, Share2, ArrowLeft, Check, MoreVertical } from 'lucide-react'
import { Avatar } from '@/components/ui/Avatar'
import { AddToPlaylist } from '@/components/ui/AddToPlaylist'
import { toAvatarProxy, toImageProxy, formatViewsShort, cn } from '@/lib/utils'
import type { ShortItem } from '@/lib/types'

// Lazily imported so video.js never runs during SSR (shared with VideoPlayer).
let vjs: typeof videojs | null = null
async function loadVideoJs() {
  if (vjs) return vjs
  const mod = await import('video.js')
  vjs = mod.default
  return vjs
}

interface Props {
  /** The Short the user opened — always rendered first in the feed. */
  initial: ShortItem
}

// How many Shorts to pull for the scroll queue, and how close to the end we get
// before asking for more.
const QUEUE_LIMIT = 40
const PREFETCH_WITHIN = 3
// How many upcoming slides to warm ahead of the active one. Each video.js
// player only mounts when its slide is centred, so without this a freshly-
// scrolled-to short pays the cold ~2-6s Piped extraction. Prefetching the next
// slides' DASH manifests warms the browser cache so they open instantly.
const PRELOAD_AHEAD = 2

// Warm the browser cache for a short's DASH manifest. Deduped, fire-and-forget;
// the dash route sends a private max-age so the player reuses this response.
const warmed = new Set<string>()
function warmManifest(id: string) {
  if (!id || warmed.has(id)) return
  warmed.add(id)
  fetch(`/api/dash/${id}`).catch(() => {})
}

export function ShortsPlayer({ initial }: Props) {
  const [items, setItems] = useState<ShortItem[]>([initial])
  const [active, setActive] = useState(0)
  // Starts unmuted — opening a Short is a user gesture, so the browser lets the
  // first one autoplay with sound, and the choice then persists across slides.
  const [muted, setMuted] = useState(false)
  const fetchedRef = useRef(false)
  const loadingMoreRef = useRef(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const slideRefs = useRef<(HTMLDivElement | null)[]>([])

  // Pull the subscription Shorts queue once, dropping the opened Short (it's
  // already first) and any dupes, then append the rest.
  const loadQueue = useCallback(async () => {
    if (loadingMoreRef.current) return
    loadingMoreRef.current = true
    try {
      const res = await fetch(`/api/shorts?limit=${QUEUE_LIMIT}`)
      if (!res.ok) return
      const data = (await res.json()) as { shorts?: ShortItem[] }
      const more = data.shorts ?? []
      setItems(prev => {
        const seen = new Set(prev.map(s => s.videoId))
        const fresh = more.filter(s => s.videoId && !seen.has(s.videoId))
        return fresh.length ? [...prev, ...fresh] : prev
      })
    } finally {
      loadingMoreRef.current = false
    }
  }, [])

  useEffect(() => {
    if (fetchedRef.current) return
    fetchedRef.current = true
    loadQueue()
  }, [loadQueue])

  // Track which slide is centred so only it plays.
  useEffect(() => {
    const root = containerRef.current
    if (!root) return
    const observer = new IntersectionObserver(
      entries => {
        for (const e of entries) {
          if (e.isIntersecting && e.intersectionRatio > 0.6) {
            const idx = Number((e.target as HTMLElement).dataset.index)
            if (!Number.isNaN(idx)) setActive(idx)
          }
        }
      },
      { root, threshold: [0.6] },
    )
    slideRefs.current.forEach(el => el && observer.observe(el))
    return () => observer.disconnect()
  }, [items.length])

  // Prefetch more Shorts as the active slide nears the end of the queue.
  useEffect(() => {
    if (items.length - active <= PREFETCH_WITHIN) loadQueue()
  }, [active, items.length, loadQueue])

  // Warm the next few slides' manifests so scrolling forward is instant.
  useEffect(() => {
    for (let i = 1; i <= PRELOAD_AHEAD; i++) {
      const next = items[active + i]
      if (next) warmManifest(next.videoId)
    }
  }, [active, items])

  return (
    <div
      ref={containerRef}
      className="h-[calc(100dvh-3.5rem-4rem)] sm:h-[calc(100dvh-3.5rem)] overflow-y-scroll snap-y snap-mandatory no-scrollbar bg-black"
    >
      {items.map((item, i) => (
        <div
          key={item.videoId}
          data-index={i}
          ref={el => { slideRefs.current[i] = el }}
          className="snap-start h-[calc(100dvh-3.5rem-4rem)] sm:h-[calc(100dvh-3.5rem)] flex items-center justify-center relative"
        >
          <ShortSlide
            item={item}
            active={i === active}
            muted={muted}
            onToggleMute={() => setMuted(m => !m)}
            onAutoplayBlocked={() => setMuted(true)}
            first={i === 0}
          />
        </div>
      ))}
    </div>
  )
}

function ShortSlide({
  item,
  active,
  muted,
  onToggleMute,
  onAutoplayBlocked,
  first,
}: {
  item: ShortItem
  active: boolean
  muted: boolean
  onToggleMute: () => void
  onAutoplayBlocked: () => void
  first: boolean
}) {
  const mountRef = useRef<HTMLDivElement>(null)
  const playerRef = useRef<ReturnType<typeof videojs> | null>(null)
  const barRef = useRef<HTMLDivElement>(null)
  const [playing, setPlaying] = useState(false)
  const [liked, setLiked] = useState(false)
  const [disliked, setDisliked] = useState(false)
  const [shared, setShared] = useState(false)
  const [current, setCurrent] = useState(0)
  const [duration, setDuration] = useState(0)
  const [scrubbing, setScrubbing] = useState(false)
  const poster = toImageProxy(item.thumbnail)

  // Mount video.js only while this slide is the active one; tear it down when it
  // scrolls away so we never run a dozen players at once.
  useEffect(() => {
    if (!active) return
    let disposed = false
    loadVideoJs().then(videojs => {
      if (disposed || !videojs || !mountRef.current) return
      const el = document.createElement('video')
      el.className = 'video-js'
      el.setAttribute('playsinline', '')
      el.style.objectFit = 'contain'
      el.style.width = '100%'
      el.style.height = '100%'
      mountRef.current.innerHTML = ''
      mountRef.current.appendChild(el)

      const player = videojs(el, {
        controls: false,
        autoplay: true,
        loop: true,
        muted,
        preload: 'auto',
        poster,
        sources: [{ src: `/api/dash/${item.videoId}`, type: 'application/dash+xml' }],
        bigPlayButton: false,
        html5: { vhs: { overrideNative: true } },
      })
      playerRef.current = player
      player.on('play', () => setPlaying(true))
      player.on('playing', () => setPlaying(true))
      player.on('pause', () => setPlaying(false))
      player.on('timeupdate', () => setCurrent(player.currentTime() ?? 0))
      player.on('durationchange', () => setDuration(player.duration() ?? 0))
      player.on('loadedmetadata', () => setDuration(player.duration() ?? 0))
      player.ready(() => {
        player.play()?.catch(() => {
          // Browsers block unmuted autoplay without a prior user gesture, which
          // would leave the Short paused (and the disc not spinning). Fall back
          // to muted playback so it still plays; the user can then unmute.
          player.muted(true)
          onAutoplayBlocked()
          player.play()?.catch(() => {})
        })
      })

      if (!document.querySelector('link[href*="video.js"]')) {
        const link = document.createElement('link')
        link.rel = 'stylesheet'
        link.href = 'https://unpkg.com/video.js@8/dist/video-js.min.css'
        document.head.appendChild(link)
      }
    })
    return () => {
      disposed = true
      if (playerRef.current) {
        playerRef.current.dispose()
        playerRef.current = null
      }
      setPlaying(false)
      setCurrent(0)
      setDuration(0)
    }
  }, [active, item.videoId, poster]) // eslint-disable-line react-hooks/exhaustive-deps

  // Keep mute in sync with the shared feed-wide toggle.
  useEffect(() => {
    playerRef.current?.muted(muted)
  }, [muted])

  const togglePlay = useCallback(() => {
    const p = playerRef.current
    if (!p) return
    if (p.paused()) p.play()?.catch(() => {})
    else p.pause()
  }, [])

  // Drag-to-scrub on the bottom progress bar — same fraction-of-width → seek
  // model the main VideoPlayer uses.
  const onBarPointerDown = useCallback((e: React.PointerEvent) => {
    e.stopPropagation()
    const p = playerRef.current
    const dur = p?.duration() ?? 0
    if (!p || !dur) return
    const fracFrom = (clientX: number) => {
      const rect = barRef.current?.getBoundingClientRect()
      if (!rect || rect.width === 0) return 0
      return Math.min(1, Math.max(0, (clientX - rect.left) / rect.width))
    }
    setScrubbing(true)
    const seek = (clientX: number) => {
      const t = fracFrom(clientX) * dur
      p.currentTime(t)
      setCurrent(t)
    }
    seek(e.clientX)
    const onMove = (ev: PointerEvent) => seek(ev.clientX)
    const onUp = () => {
      setScrubbing(false)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }, [])

  const toggleLike = useCallback(() => {
    setDisliked(false) // like and dislike are mutually exclusive, as on YouTube
    setLiked(prev => {
      const next = !prev
      if (next) {
        fetch('/api/liked', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ video_id: item.videoId, title: item.title, author: item.author, length_seconds: 0 }),
        }).catch(() => {})
      } else {
        fetch(`/api/liked/${item.videoId}`, { method: 'DELETE' }).catch(() => {})
      }
      return next
    })
  }, [item.videoId, item.title, item.author])

  // Dislike is cosmetic (no backend endpoint, as YouTube itself no longer
  // surfaces dislike counts); toggling it just clears any like.
  const toggleDislike = useCallback(() => {
    setDisliked(prev => {
      const next = !prev
      if (next && liked) {
        setLiked(false)
        fetch(`/api/liked/${item.videoId}`, { method: 'DELETE' }).catch(() => {})
      }
      return next
    })
  }, [liked, item.videoId])

  const share = useCallback(async () => {
    const url = `${window.location.origin}/shorts/${item.videoId}`
    if (navigator.share) {
      await navigator.share({ title: item.title, url }).catch(() => {})
    } else {
      await navigator.clipboard.writeText(url).catch(() => {})
      setShared(true)
      setTimeout(() => setShared(false), 2000)
    }
  }, [item.videoId, item.title])

  return (
    <div className="relative h-full w-full max-w-[min(100%,calc((100dvh-3.5rem)*0.5625))] mx-auto">
      {/* Poster underlay — shown until/while the active player paints, and as the
          still frame for inactive slides. */}
      <img src={poster} alt="" className="absolute inset-0 w-full h-full object-contain" />

      {/* Player mount (active slide only) */}
      <div
        ref={mountRef}
        className="absolute inset-0 [&_.video-js]:w-full [&_.video-js]:h-full [&_video]:w-full [&_video]:h-full"
      />

      {/* Tap surface: toggle play/pause on the active slide. */}
      <button
        type="button"
        aria-label={playing ? 'Pause' : 'Play'}
        onClick={togglePlay}
        className="absolute inset-0 z-10"
      />

      {/* Center play glyph when paused. */}
      {active && !playing && (
        <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-20 flex items-center justify-center w-16 h-16 rounded-full bg-black/50">
          <Play size={30} className="text-white translate-x-0.5" fill="currentColor" />
        </div>
      )}

      {/* Back button (first slide only — escapes the feed). */}
      {first && (
        <Link
          href="/"
          aria-label="Back"
          className="absolute top-3 left-3 z-30 flex items-center justify-center w-9 h-9 rounded-full bg-black/40 text-white hover:bg-black/60"
        >
          <ArrowLeft size={20} />
        </Link>
      )}

      {/* Top-right controls: mute toggle + a three-dot menu (settings come later). */}
      <div className="absolute top-3 right-3 z-30 flex items-center gap-2">
        <button
          type="button"
          onClick={onToggleMute}
          aria-label={muted ? 'Unmute' : 'Mute'}
          className="flex items-center justify-center w-9 h-9 rounded-full bg-black/40 text-white hover:bg-black/60"
        >
          {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
        </button>
        <button
          type="button"
          aria-label="More"
          className="flex items-center justify-center w-9 h-9 rounded-full bg-black/40 text-white hover:bg-black/60"
        >
          <MoreVertical size={18} />
        </button>
      </div>

      {/* Right-hand action rail: like, dislike, comments, share, add-to-playlist,
          and the creator's sound disc — mirrors YouTube's Shorts rail. Sits low
          enough that the disc lines up with the channel avatar in the meta. */}
      <div className="absolute right-2 bottom-[72px] z-30 flex flex-col items-center gap-4">
        <button type="button" onClick={toggleLike} className="flex flex-col items-center gap-1 text-white" aria-label="Like">
          <span className="flex items-center justify-center w-11 h-11 rounded-full bg-black/40 hover:bg-black/60">
            <ThumbsUp size={24} className={cn(liked && 'fill-white')} />
          </span>
          <span className="text-xs font-medium">Like</span>
        </button>
        <button type="button" onClick={toggleDislike} className="flex flex-col items-center gap-1 text-white" aria-label="Dislike">
          <span className="flex items-center justify-center w-11 h-11 rounded-full bg-black/40 hover:bg-black/60">
            <ThumbsDown size={24} className={cn(disliked && 'fill-white')} />
          </span>
          <span className="text-xs font-medium">Dislike</span>
        </button>
        <Link href={`/watch?v=${item.videoId}`} className="flex flex-col items-center gap-1 text-white" aria-label="Comments">
          <span className="flex items-center justify-center w-11 h-11 rounded-full bg-black/40 hover:bg-black/60">
            <MessageCircle size={24} />
          </span>
          <span className="text-xs font-medium">Comments</span>
        </Link>
        <button type="button" onClick={share} className="flex flex-col items-center gap-1 text-white" aria-label="Share">
          <span className="flex items-center justify-center w-11 h-11 rounded-full bg-black/40 hover:bg-black/60">
            {shared ? <Check size={24} /> : <Share2 size={24} />}
          </span>
          <span className="text-xs font-medium">{shared ? 'Copied' : 'Share'}</span>
        </button>
        {/* Replaces YouTube's Remix: reuses the watch-page playlist component. */}
        <AddToPlaylist videoId={item.videoId} title={item.title} author={item.author} lengthSeconds={0} variant="rail" />
        {/* Sound disc — the creator's avatar, for using this Short's audio. Spins
            while it plays, like YouTube's sound thumbnail. transform-gpu forces a
            compositing layer so the rotation doesn't leave a sub-pixel artifact. */}
        <Link href={`/channel/${item.authorId}`} aria-label="Sound">
          <span
            className={cn('block rounded-full overflow-hidden ring-2 ring-white/40 transform-gpu', playing && 'animate-spin')}
            style={playing ? { animationDuration: '5s', willChange: 'transform' } : undefined}
          >
            <Avatar src={toAvatarProxy(item.avatar)} name={item.author} size="sm" />
          </span>
        </Link>
      </div>

      {/* Bottom meta: channel + title. The gradient spans the full width (so the
          bottom-right corner isn't left undarkened/lighter than the rest); the
          text is padded clear of the action rail. */}
      <div className="absolute left-0 right-0 bottom-0 z-20 p-3 pb-5 pr-16 bg-gradient-to-t from-black/70 to-transparent">
        <Link href={`/channel/${item.authorId}`} className="flex items-center gap-2 mb-2">
          <Avatar src={toAvatarProxy(item.avatar)} name={item.author} size="sm" className="flex-shrink-0" />
          <span className="text-white text-sm font-medium truncate">{item.author}</span>
        </Link>
        <p className="text-white text-sm line-clamp-2">{item.title}</p>
        {item.views != null && (
          <p className="text-white/70 text-xs mt-1">{formatViewsShort(item.views)} views</p>
        )}
      </div>

      {/* Scrubbable progress bar pinned to the bottom edge (active slide only). */}
      {active && (
        <div
          ref={barRef}
          onPointerDown={onBarPointerDown}
          className="group/bar absolute bottom-0 left-0 right-0 z-40 flex items-end h-5 cursor-pointer touch-none"
        >
          <div className={cn('relative w-full bg-white/30 transition-[height]', scrubbing ? 'h-[5px]' : 'h-[3px] group-hover/bar:h-[5px]')}>
            <div
              className="absolute inset-y-0 left-0 bg-red-600"
              style={{ width: `${duration > 0 ? (current / duration) * 100 : 0}%` }}
            />
            <div
              className={cn('absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-red-600 transition-opacity', scrubbing ? 'opacity-100' : 'opacity-0 group-hover/bar:opacity-100')}
              style={{ left: `${duration > 0 ? (current / duration) * 100 : 0}%` }}
            />
          </div>
        </div>
      )}
    </div>
  )
}
