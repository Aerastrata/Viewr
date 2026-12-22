'use client'

import { useEffect, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { Ban, MoreVertical, ThumbsDown } from 'lucide-react'
import { cn, formatDuration, formatViewsShort, getBestThumbnail, getBestAvatar } from '@/lib/utils'
import { Avatar } from '@/components/ui/Avatar'
import { fetchWatchProgress } from '@/lib/watch-progress'
import type { Video } from '@/lib/types'

interface VideoCardProps {
  video: Video
  layout?: 'grid' | 'list' | 'tv'
  className?: string
  // Avatar URL to use instead of the video's own authorThumbnails. Playlist- and
  // search-sourced videos omit authorThumbnails, so on a channel page (where every
  // card is the same author) we pass the channel's avatar down as a fallback.
  authorAvatar?: string
  // Show the "..." negative-feedback menu (home feed only). When a signal is
  // sent the card calls onHide so the feed can drop it immediately.
  showFeedback?: boolean
  onHide?: (videoId: string) => void
}

// Fraction (0–1) of this video already watched by the active profile, or null
// while loading / if never watched. Resolved through the batching loader so a
// whole grid coalesces into one request.
function useWatchedFraction(videoId: string, lengthSeconds: number): number | null {
  const [fraction, setFraction] = useState<number | null>(null)
  useEffect(() => {
    let alive = true
    fetchWatchProgress(videoId).then(p => {
      if (!alive || !p) return
      const total = p.duration || lengthSeconds
      if (!total) return
      setFraction(Math.min(p.position / total, 1))
    })
    return () => { alive = false }
  }, [videoId, lengthSeconds])
  return fraction
}

export function VideoCard({ video, layout = 'grid', className, authorAvatar, showFeedback, onHide }: VideoCardProps) {
  // List rows are small; grid/tv cards are large and hi-DPI, so pull a sharper source.
  const thumb = getBestThumbnail(video.videoThumbnails, layout === 'list' ? 480 : 1280)
  // Shorts open the dedicated vertical player instead of the watch page.
  const watchHref = video.isShort ? `/shorts/${video.videoId}` : `/watch?v=${video.videoId}`
  const watched = useWatchedFraction(video.videoId, video.lengthSeconds)
  const [hidden, setHidden] = useState(false)
  const handleHide = onHide ?? (() => setHidden(true))
  const menu = showFeedback ? <CardMenu video={video} onHide={handleHide} /> : null

  if (hidden) return null

  if (layout === 'list') {
    return (
      <Link
        href={watchHref}
        className={cn('flex gap-3 group', className)}
      >
        <div className="relative flex-shrink-0 w-40 aspect-video rounded-lg overflow-hidden bg-yt-bg-card">
          <Image src={thumb} alt={video.title} fill className="object-cover" sizes="160px" />
          <LiveBadge live={video.liveNow} />
          <DurationBadge seconds={video.lengthSeconds} />
          <WatchedBar fraction={watched} />
          {menu}
        </div>
        <div className="flex flex-col gap-1 min-w-0">
          <p className="text-yt-text text-sm font-medium line-clamp-2 group-hover:text-white">
            {video.title}
          </p>
          <p className="text-yt-text-muted text-xs">{video.author}</p>
          {metaText(video.viewCount, video.publishedText) && (
            <p className="text-yt-text-muted text-xs">{metaText(video.viewCount, video.publishedText)}</p>
          )}
        </div>
      </Link>
    )
  }

  if (layout === 'tv') {
    return (
      <Link
        href={`/tv/watch?v=${video.videoId}`}
        className={cn(
          'group flex flex-col gap-3 rounded-xl overflow-hidden',
          'focus:outline-none focus:ring-4 focus:ring-white',
          className,
        )}
        tabIndex={0}
      >
        <div className="relative aspect-video rounded-xl overflow-hidden bg-yt-bg-card">
          <Image src={thumb} alt={video.title} fill className="object-cover transition-transform group-focus:scale-105" sizes="400px" />
          <LiveBadge live={video.liveNow} large />
          <DurationBadge seconds={video.lengthSeconds} large />
        </div>
        <div className="px-1">
          <p className="text-yt-text text-lg font-medium line-clamp-2 group-focus:text-white">
            {video.title}
          </p>
          <p className="text-yt-text-muted text-base mt-1">{video.author}</p>
          {metaText(video.viewCount, video.publishedText, false) && (
            <p className="text-yt-text-muted text-sm">{metaText(video.viewCount, video.publishedText, false)}</p>
          )}
        </div>
      </Link>
    )
  }

  // Default: grid
  return (
    <Link href={watchHref} className={cn('group flex flex-col gap-2', className)}>
      <div className="relative aspect-video rounded-xl overflow-hidden bg-yt-bg-card">
        <Image
          src={thumb}
          alt={video.title}
          fill
          className="object-cover transition-transform duration-200 group-hover:scale-105"
          sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
        />
        <LiveBadge live={video.liveNow} />
        <DurationBadge seconds={video.lengthSeconds} />
        <WatchedBar fraction={watched} />
        {menu}
      </div>
      <div className="flex gap-3">
        <Avatar src={authorAvatar || getBestAvatar(video.authorThumbnails)} name={video.author} size="sm" />
        <div className="flex flex-col min-w-0">
          <p className="text-yt-text text-sm font-medium line-clamp-2 leading-snug">
            {video.title}
          </p>
          <p className="text-yt-text-muted text-xs mt-1">{video.author}</p>
          {metaText(video.viewCount, video.publishedText) && (
            <p className="text-yt-text-muted text-xs">{metaText(video.viewCount, video.publishedText)}</p>
          )}
        </div>
      </div>
    </Link>
  )
}

// "..." overlay menu for negative feedback. Sits on the thumbnail and reveals on
// hover/focus. Each action records a signal and removes the card from the feed.
// Buttons preventDefault/stopPropagation so a click never triggers the card's
// surrounding navigation Link.
function CardMenu({ video, onHide }: { video: Video; onHide: (videoId: string) => void }) {
  const [open, setOpen] = useState(false)

  async function send(e: React.MouseEvent, body: Record<string, string>) {
    e.preventDefault()
    e.stopPropagation()
    setOpen(false)
    try {
      await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
    } catch {
      // best-effort; still hide locally so the action feels responsive
    }
    onHide(video.videoId)
  }

  return (
    <>
      <button
        type="button"
        aria-label="More options"
        onClick={(e) => { e.preventDefault(); e.stopPropagation(); setOpen(o => !o) }}
        className="absolute top-1 right-1 z-10 rounded-full bg-black/70 p-1 text-white opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
      >
        <MoreVertical size={18} />
      </button>
      {open && (
        <>
          {/* Click-catcher so tapping elsewhere closes the menu. */}
          <div
            className="fixed inset-0 z-20"
            onClick={(e) => { e.preventDefault(); e.stopPropagation(); setOpen(false) }}
          />
          <div className="absolute top-9 right-1 z-30 w-56 rounded-lg border border-yt-border bg-yt-bg-card py-1 shadow-lg">
            <button
              type="button"
              onClick={(e) => send(e, { video_id: video.videoId, channel: video.author, kind: 'not_interested' })}
              className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-yt-text hover:bg-yt-bg-hover"
            >
              <ThumbsDown size={16} /> Not interested
            </button>
            <button
              type="button"
              onClick={(e) => send(e, { channel: video.author, kind: 'block_channel' })}
              className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-yt-text hover:bg-yt-bg-hover"
            >
              <Ban size={16} /> Don&apos;t recommend this channel
            </button>
          </div>
        </>
      )}
    </>
  )
}

// Builds the "12K views · 3 days ago" meta line, omitting whichever pieces are
// missing. Playlist-sourced videos often lack viewCount/publishedText, so this
// returns '' (falsy) when there's nothing to show and the caller hides the line.
function metaText(viewCount?: number, publishedText?: string, withViewsWord = true): string {
  const parts: string[] = []
  if (viewCount != null && viewCount > 0) parts.push(withViewsWord ? `${formatViewsShort(viewCount)} views` : formatViewsShort(viewCount))
  if (publishedText) parts.push(publishedText)
  return parts.join(' · ')
}

// Blue "resume" bar pinned to the bottom of the thumbnail, sized to how much
// of the video the active profile has watched. Hidden until progress loads.
function WatchedBar({ fraction }: { fraction: number | null }) {
  if (fraction === null || fraction <= 0) return null
  return (
    <div className="absolute bottom-0 left-0 right-0 h-1 bg-black/40">
      <div
        className="h-full bg-yt-accent"
        style={{ width: `${Math.min(fraction, 1) * 100}%` }}
      />
    </div>
  )
}

// Red "LIVE" pill shown only while a video is actively streaming (liveNow).
// Sits top-left so it never collides with the bottom-right duration badge.
function LiveBadge({ live, large }: { live?: boolean; large?: boolean }) {
  if (!live) return null
  return (
    <span
      className={cn(
        'absolute top-1 left-1 flex items-center gap-1 rounded bg-red-600 font-medium uppercase text-white',
        large ? 'px-1.5 py-0.5 text-sm' : 'px-1 py-0.5 text-xs',
      )}
    >
      <span className="inline-block h-1.5 w-1.5 rounded-full bg-white" />
      Live
    </span>
  )
}

function DurationBadge({ seconds, large }: { seconds: number; large?: boolean }) {
  if (!seconds) return null
  return (
    <span
      className={cn(
        'absolute bottom-1 right-1 bg-black/80 text-white rounded px-1',
        large ? 'text-sm py-0.5' : 'text-xs py-0.5',
      )}
    >
      {formatDuration(seconds)}
    </span>
  )
}
