'use client'

import { useEffect, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { X } from 'lucide-react'
import { formatDuration, formatViewsShort, getBestThumbnail, getBestAvatar } from '@/lib/utils'
import { Avatar } from '@/components/ui/Avatar'
import { fetchWatchProgress } from '@/lib/watch-progress'
import type { Video } from '@/lib/types'

// Fraction (0–1) of this video the active profile has watched, via the batching
// loader so a whole list coalesces into one request. Mirrors VideoCard's hook;
// kept local so the library row doesn't depend on VideoCard's list layout (which
// is shared with search/related and must not gain an avatar or remove button).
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

// "12K views · 3 days ago", omitting whichever piece is missing.
function metaText(viewCount?: number, publishedText?: string): string {
  const parts: string[] = []
  if (viewCount != null && viewCount > 0) parts.push(`${formatViewsShort(viewCount)} views`)
  if (publishedText) parts.push(publishedText)
  return parts.join(' · ')
}

interface Props {
  video: Video
  onRemove?: (videoId: string) => void
  removeLabel?: string
}

/**
 * A feed-style list row for the library/history pages: large thumbnail with a
 * duration badge and resume (watched) bar, the channel avatar, title, channel,
 * and the views·published meta line — plus an optional hover remove button.
 */
export function LibraryVideoRow({ video, onRemove, removeLabel = 'Remove' }: Props) {
  const thumb = getBestThumbnail(video.videoThumbnails, 480)
  const watched = useWatchedFraction(video.videoId, video.lengthSeconds)
  const meta = metaText(video.viewCount, video.publishedText)

  return (
    <div className="flex gap-3 group relative">
      <Link href={`/watch?v=${video.videoId}`} className="flex gap-3 flex-1 min-w-0">
        <div className="relative w-40 sm:w-48 aspect-video flex-shrink-0 rounded-lg overflow-hidden bg-yt-bg-card">
          <Image src={thumb} alt={video.title} fill className="object-cover" sizes="192px" />
          {video.lengthSeconds > 0 && (
            <span className="absolute bottom-1 right-1 bg-black/80 text-white rounded px-1 text-xs py-0.5">
              {formatDuration(video.lengthSeconds)}
            </span>
          )}
          {watched !== null && watched > 0 && (
            <div className="absolute bottom-0 left-0 right-0 h-1 bg-black/40">
              <div className="h-full bg-yt-accent" style={{ width: `${Math.min(watched, 1) * 100}%` }} />
            </div>
          )}
        </div>
        <div className="flex flex-col gap-1 min-w-0 py-0.5">
          <p className="text-yt-text text-sm font-medium line-clamp-2 leading-snug group-hover:text-white">
            {video.title || video.videoId}
          </p>
          <div className="flex items-center gap-2 min-w-0">
            <Avatar src={getBestAvatar(video.authorThumbnails)} name={video.author} size="xs" />
            <span className="text-yt-text-muted text-xs truncate">{video.author}</span>
          </div>
          {meta && <p className="text-yt-text-muted text-xs">{meta}</p>}
        </div>
      </Link>

      {onRemove && (
        <button
          onClick={() => onRemove(video.videoId)}
          className="absolute top-0 right-0 p-1 rounded-full bg-yt-bg-hover text-yt-text-muted hover:text-yt-text opacity-0 group-hover:opacity-100 transition-opacity"
          aria-label={removeLabel}
        >
          <X size={14} />
        </button>
      )}
    </div>
  )
}
