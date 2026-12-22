'use client'

import { useState } from 'react'
import { LibraryVideoRow } from './LibraryVideoRow'
import type { Video } from '@/lib/types'

interface Props {
  initialItems: Video[]
  // API base for per-item DELETE, e.g. '/api/liked' or '/api/watch-later'.
  endpoint: string
  emptyLabel: string
}

export function SavedVideoList({ initialItems, endpoint, emptyLabel }: Props) {
  const [items, setItems] = useState(initialItems)

  async function remove(videoId: string) {
    setItems(prev => prev.filter(i => i.videoId !== videoId))
    await fetch(`${endpoint}/${videoId}`, { method: 'DELETE' })
  }

  if (!items.length) {
    return <p className="text-yt-text-muted text-sm py-12 text-center">{emptyLabel}</p>
  }

  return (
    <div className="flex flex-col gap-4 max-w-3xl">
      {items.map(video => (
        <LibraryVideoRow key={video.videoId} video={video} onRemove={remove} />
      ))}
    </div>
  )
}
