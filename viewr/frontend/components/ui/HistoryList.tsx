'use client'

import { useMemo, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { Trash2, Play } from 'lucide-react'
import { getBestThumbnail } from '@/lib/utils'
import { LibraryVideoRow } from './LibraryVideoRow'
import type { Video } from '@/lib/types'

interface HistoryItem {
  video: Video
  watchedAt: string
  isShort: boolean
}

// Group label for a watched date, YouTube-style: "Today", "Yesterday", a weekday
// name for the rest of the current week, then a "9 June"-style date for anything
// older. Computed off calendar-day boundaries (not raw 24h spans) so something
// watched late last night reads as "Yesterday", not "Today".
function dayLabel(watchedAt: string): string {
  const d = new Date(watchedAt)
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const diffDays = Math.round((startOf(new Date()) - startOf(d)) / 86_400_000)
  if (diffDays <= 0) return 'Today'
  if (diffDays === 1) return 'Yesterday'
  if (diffDays < 7) return d.toLocaleDateString(undefined, { weekday: 'long' })
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'long' })
}

export function HistoryList({ initialItems }: { initialItems: HistoryItem[] }) {
  const [items, setItems] = useState(initialItems)

  // Rows arrive newest-first, so same-day rows are contiguous; collapse runs of
  // the same label into sections. Recomputed on removal.
  const groups = useMemo(() => {
    const out: { label: string; items: HistoryItem[] }[] = []
    for (const item of items) {
      const label = dayLabel(item.watchedAt)
      const last = out[out.length - 1]
      if (last && last.label === label) last.items.push(item)
      else out.push({ label, items: [item] })
    }
    return out
  }, [items])

  async function removeOne(videoId: string) {
    setItems(prev => prev.filter(i => i.video.videoId !== videoId))
    await fetch(`/api/history/${videoId}`, { method: 'DELETE' })
  }

  async function clearAll() {
    if (!confirm('Clear all watch history?')) return
    setItems([])
    await fetch('/api/history', { method: 'DELETE' })
  }

  if (!items.length) {
    return (
      <div className="flex flex-col items-center justify-center h-64 text-yt-text-muted gap-2">
        <p className="text-lg">No watch history yet</p>
        <p className="text-sm">Videos you watch will appear here</p>
      </div>
    )
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-yt-text text-2xl font-semibold">Watch history</h1>
        <button
          onClick={clearAll}
          className="flex items-center gap-2 px-4 py-2 rounded-full border border-yt-border text-yt-text-muted hover:text-yt-text hover:bg-yt-bg-hover text-sm transition-colors"
        >
          <Trash2 size={15} />
          Clear all
        </button>
      </div>

      <div className="flex flex-col gap-8 max-w-3xl">
        {groups.map(group => {
          // Shorts get their own horizontal row at the top of the day so a binge
          // of vertical clips doesn't bury the regular videos in the list below.
          const shorts = group.items.filter(i => i.isShort)
          const regular = group.items.filter(i => !i.isShort)
          return (
            <section key={group.label}>
              <h2 className="text-yt-text text-lg font-semibold mb-4">{group.label}</h2>
              {shorts.length > 0 && (
                <div className="mb-4">
                  <div className="flex items-center gap-2 mb-2">
                    <span className="flex items-center justify-center w-5 h-5 rounded-full bg-red-600">
                      <Play size={11} className="text-white translate-x-px" fill="currentColor" />
                    </span>
                    <h3 className="text-yt-text text-sm font-semibold">Shorts</h3>
                  </div>
                  <div className="flex gap-3 overflow-x-auto pb-2">
                    {shorts.map(item => (
                      <Link
                        key={item.video.videoId}
                        href={`/shorts/${item.video.videoId}`}
                        className="group flex-shrink-0 w-28"
                      >
                        <div className="relative w-28 aspect-[9/16] rounded-xl overflow-hidden bg-yt-bg-card">
                          <Image
                            src={getBestThumbnail(item.video.videoThumbnails, 480)}
                            alt={item.video.title}
                            fill
                            className="object-cover transition-transform duration-200 group-hover:scale-105"
                            sizes="112px"
                          />
                        </div>
                        <p className="text-yt-text text-xs font-medium line-clamp-2 mt-1 leading-snug">
                          {item.video.title || item.video.videoId}
                        </p>
                      </Link>
                    ))}
                  </div>
                </div>
              )}
              {regular.length > 0 && (
                <div className="flex flex-col gap-4">
                  {regular.map(item => (
                    <LibraryVideoRow
                      key={item.video.videoId}
                      video={item.video}
                      onRemove={removeOne}
                      removeLabel="Remove from history"
                    />
                  ))}
                </div>
              )}
            </section>
          )
        })}
      </div>
    </div>
  )
}
