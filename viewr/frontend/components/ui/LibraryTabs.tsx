'use client'

import { useState } from 'react'
import { cn } from '@/lib/utils'
import { LibraryVideoRow } from './LibraryVideoRow'
import type { Video } from '@/lib/types'

interface Props {
  history: Video[]
  watchLater: Video[]
  liked: Video[]
}

type Tab = 'history' | 'watch-later' | 'liked'

export function LibraryTabs({ history: initialHistory, watchLater: initialWatchLater, liked: initialLiked }: Props) {
  const [tab, setTab] = useState<Tab>('history')
  const [history, setHistory]         = useState(initialHistory)
  const [watchLater, setWatchLater]   = useState(initialWatchLater)
  const [liked, setLiked]             = useState(initialLiked)

  async function removeHistory(videoId: string) {
    setHistory(prev => prev.filter(i => i.videoId !== videoId))
    await fetch(`/api/history/${videoId}`, { method: 'DELETE' })
  }

  async function removeWatchLater(videoId: string) {
    setWatchLater(prev => prev.filter(i => i.videoId !== videoId))
    await fetch(`/api/watch-later/${videoId}`, { method: 'DELETE' })
  }

  async function removeLiked(videoId: string) {
    setLiked(prev => prev.filter(i => i.videoId !== videoId))
    await fetch(`/api/liked/${videoId}`, { method: 'DELETE' })
  }

  const TABS: { id: Tab; label: string; count: number }[] = [
    { id: 'history',      label: 'History',      count: history.length },
    { id: 'watch-later',  label: 'Watch later',  count: watchLater.length },
    { id: 'liked',        label: 'Liked',         count: liked.length },
  ]

  const active =
    tab === 'history' ? { items: history, onRemove: removeHistory, empty: 'No watch history yet', removeLabel: 'Remove from history' }
    : tab === 'watch-later' ? { items: watchLater, onRemove: removeWatchLater, empty: 'No videos saved to watch later', removeLabel: 'Remove' }
    : { items: liked, onRemove: removeLiked, empty: 'No liked videos yet', removeLabel: 'Remove' }

  return (
    <div>
      <h1 className="text-yt-text text-2xl font-semibold mb-4">Library</h1>

      {/* Tab bar */}
      <div className="flex mb-6 gap-1">
        {TABS.map(t => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={cn(
              'px-4 py-2.5 text-sm font-medium transition-colors rounded-t',
              tab === t.id
                ? 'text-yt-text border-b-2 border-yt-text'
                : 'text-yt-text-muted hover:text-yt-text',
            )}
          >
            {t.label}
            {t.count > 0 && (
              <span className="ml-1.5 text-yt-text-muted text-xs">({t.count})</span>
            )}
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-4 max-w-3xl">
        {!active.items.length && (
          <p className="text-yt-text-muted text-sm py-12 text-center">{active.empty}</p>
        )}
        {active.items.map(video => (
          <LibraryVideoRow
            key={video.videoId}
            video={video}
            onRemove={active.onRemove}
            removeLabel={active.removeLabel}
          />
        ))}
      </div>
    </div>
  )
}
