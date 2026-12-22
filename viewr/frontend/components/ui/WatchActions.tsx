'use client'

import { useState } from 'react'
import { ThumbsUp, Clock, Share2, Check } from 'lucide-react'
import { cn } from '@/lib/utils'
import { AddToPlaylist } from '@/components/ui/AddToPlaylist'


interface Props {
  videoId: string
  title: string
  author: string
  lengthSeconds: number
  likeCount: number
  initialLiked?: boolean
  initialSaved?: boolean
}

export function WatchActions({ videoId, title, author, lengthSeconds, likeCount, initialLiked = false, initialSaved = false }: Props) {
  const [liked, setLiked]           = useState(initialLiked)
  const [savedLater, setSavedLater] = useState(initialSaved)
  const [shared, setShared]         = useState(false)

  async function toggleLike() {
    const next = !liked
    setLiked(next)
    if (next) {
      await fetch('/api/liked', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ video_id: videoId, title, author, length_seconds: lengthSeconds }),
      })
    } else {
      await fetch(`/api/liked/${videoId}`, { method: 'DELETE' })
    }
  }

  async function toggleWatchLater() {
    const next = !savedLater
    setSavedLater(next)
    if (next) {
      await fetch('/api/watch-later', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ video_id: videoId, title, author, length_seconds: lengthSeconds }),
      })
    } else {
      await fetch(`/api/watch-later/${videoId}`, { method: 'DELETE' })
    }
  }

  async function share() {
    const url = `${window.location.origin}/watch?v=${videoId}`
    if (navigator.share) {
      await navigator.share({ title, url }).catch(() => {})
    } else {
      await navigator.clipboard.writeText(url).catch(() => {})
      setShared(true)
      setTimeout(() => setShared(false), 2000)
    }
  }

  return (
    <div className="flex items-center gap-2 flex-wrap">
      <button
        onClick={toggleLike}
        className={cn(
          'flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium transition-colors',
          liked
            ? 'bg-yt-text text-yt-bg hover:bg-yt-text/80'
            : 'bg-yt-bg-hover hover:bg-yt-border text-yt-text',
        )}
      >
        {liked ? <Check size={16} /> : <ThumbsUp size={16} />}
        {liked ? 'Liked' : likeCount ? likeCount.toLocaleString() : 'Like'}
      </button>

      <button
        onClick={toggleWatchLater}
        className={cn(
          'flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium transition-colors',
          savedLater
            ? 'bg-yt-text text-yt-bg hover:bg-yt-text/80'
            : 'bg-yt-bg-hover hover:bg-yt-border text-yt-text',
        )}
      >
        {savedLater ? <Check size={16} /> : <Clock size={16} />}
        {savedLater ? 'Saved' : 'Save'}
      </button>

      <AddToPlaylist videoId={videoId} title={title} author={author} lengthSeconds={lengthSeconds} />

      <button
        onClick={share}
        className="flex items-center gap-2 px-4 py-2 rounded-full bg-yt-bg-hover hover:bg-yt-border text-yt-text text-sm font-medium transition-colors"
      >
        <Share2 size={16} />
        {shared ? 'Copied!' : 'Share'}
      </button>
    </div>
  )
}
