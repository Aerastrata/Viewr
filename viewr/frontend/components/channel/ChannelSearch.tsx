'use client'

import { useEffect, useRef, useState } from 'react'
import { Search, X } from 'lucide-react'
import { VideoCard } from '@/components/ui/VideoCard'
import { PlaylistCard } from './PlaylistCard'
import type { SearchResult, Video, ChannelPlaylist } from '@/lib/types'

// In-channel search: debounced query against /api/channels/{id}/search, split
// into video and playlist result sections.
export function ChannelSearch({
  channelId,
  onClose,
  authorAvatar,
}: {
  channelId: string
  onClose: () => void
  authorAvatar?: string
}) {
  const [q, setQ] = useState('')
  const [results, setResults] = useState<SearchResult[]>([])
  const [loading, setLoading] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  useEffect(() => {
    const term = q.trim()
    if (!term) {
      setResults([])
      setLoading(false)
      return
    }
    setLoading(true)
    let alive = true
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/channels/${channelId}/search?q=${encodeURIComponent(term)}`)
        const data: SearchResult[] = await res.json()
        if (alive) setResults(Array.isArray(data) ? data : [])
      } catch {
        if (alive) setResults([])
      } finally {
        if (alive) setLoading(false)
      }
    }, 350)
    return () => {
      alive = false
      clearTimeout(t)
    }
  }, [q, channelId])

  const videos = results.filter(r => r.type === 'video' && r.videoId)
  const playlists = results.filter(r => r.type === 'playlist' && r.playlistId)

  return (
    <div>
      <div className="mb-6 flex items-center gap-2 rounded-full bg-yt-bg-hover px-4 py-2">
        <Search size={18} className="text-yt-text-muted" />
        <input
          ref={inputRef}
          value={q}
          onChange={e => setQ(e.target.value)}
          placeholder="Search this channel"
          className="flex-1 bg-transparent text-yt-text placeholder:text-yt-text-muted focus:outline-none"
        />
        <button onClick={onClose} aria-label="Close search" className="text-yt-text-muted hover:text-yt-text">
          <X size={18} />
        </button>
      </div>

      {loading && <p className="py-8 text-center text-yt-text-muted">Searching…</p>}

      {!loading && q.trim() && results.length === 0 && (
        <p className="py-8 text-center text-yt-text-muted">No results for “{q.trim()}”.</p>
      )}

      {playlists.length > 0 && (
        <div className="mb-8">
          <h3 className="mb-3 text-yt-text font-semibold">Playlists</h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
            {playlists.map(r => (
              <PlaylistCard
                key={r.playlistId}
                playlist={{
                  title: r.title ?? '',
                  playlistId: r.playlistId!,
                  playlistThumbnail: r.playlistThumbnail ?? '',
                  videoCount: r.videoCount ?? 0,
                } as ChannelPlaylist}
              />
            ))}
          </div>
        </div>
      )}

      {videos.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
          {videos.map(r => (
            <VideoCard key={r.videoId} video={r as unknown as Video} layout="grid" authorAvatar={authorAvatar} />
          ))}
        </div>
      )}
    </div>
  )
}
