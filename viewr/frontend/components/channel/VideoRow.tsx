'use client'

import { useRef } from 'react'
import Link from 'next/link'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { VideoCard } from '@/components/ui/VideoCard'
import type { Video } from '@/lib/types'

interface VideoRowProps {
  title: string
  videos: Video[]
  // Optional "Play all" / "View" target shown next to the title.
  href?: string
  hrefLabel?: string
  authorAvatar?: string
}

// Horizontal, scroll-snapping shelf of video cards with chevron buttons —
// the "playlist row" building block for the channel Home tab.
export function VideoRow({ title, videos, href, hrefLabel = 'Play all', authorAvatar }: VideoRowProps) {
  const scroller = useRef<HTMLDivElement>(null)

  function scrollBy(dir: 1 | -1) {
    const el = scroller.current
    if (!el) return
    el.scrollBy({ left: dir * el.clientWidth * 0.9, behavior: 'smooth' })
  }

  if (!videos.length) return null

  return (
    <section className="mb-8">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-yt-text text-lg font-semibold truncate">{title}</h2>
        <div className="flex items-center gap-1">
          {href && (
            <Link
              href={href}
              className="mr-1 rounded-full px-3 py-1.5 text-sm font-medium text-yt-text hover:bg-yt-bg-hover whitespace-nowrap"
            >
              {hrefLabel}
            </Link>
          )}
          <button
            onClick={() => scrollBy(-1)}
            aria-label="Scroll left"
            className="hidden sm:grid place-items-center h-9 w-9 rounded-full bg-yt-bg-hover text-yt-text hover:bg-yt-bg-card"
          >
            <ChevronLeft size={20} />
          </button>
          <button
            onClick={() => scrollBy(1)}
            aria-label="Scroll right"
            className="hidden sm:grid place-items-center h-9 w-9 rounded-full bg-yt-bg-hover text-yt-text hover:bg-yt-bg-card"
          >
            <ChevronRight size={20} />
          </button>
        </div>
      </div>

      <div
        ref={scroller}
        className="flex gap-4 overflow-x-auto pb-2 snap-x scroll-smooth [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {videos.map(v => (
          <div key={v.videoId} className="snap-start shrink-0 w-64">
            <VideoCard video={v} layout="grid" authorAvatar={authorAvatar} />
          </div>
        ))}
      </div>
    </section>
  )
}
