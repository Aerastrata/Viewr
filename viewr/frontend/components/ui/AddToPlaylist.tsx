'use client'

import { useEffect, useRef, useState } from 'react'
import { ListPlus, Check, Plus } from 'lucide-react'

interface Props {
  videoId: string
  title: string
  author: string
  lengthSeconds: number
  // 'pill' is the watch-page toolbar button; 'rail' is the circular icon used in
  // the vertical Shorts action rail (icon over a label, menu opens upward).
  variant?: 'pill' | 'rail'
}

interface PlaylistOption {
  id: number
  title: string
  has_video: boolean
}

export function AddToPlaylist({ videoId, title, author, lengthSeconds, variant = 'pill' }: Props) {
  const rail = variant === 'rail'
  const [open, setOpen] = useState(false)
  const [playlists, setPlaylists] = useState<PlaylistOption[]>([])
  const [creating, setCreating] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    fetch(`/api/playlists?video_id=${videoId}`)
      .then(r => r.json())
      .then(setPlaylists)
      .catch(() => {})
  }, [open, videoId])

  useEffect(() => {
    if (!open) return
    function onClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false); setCreating(false); setNewTitle('')
      }
    }
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [open])

  async function toggle(p: PlaylistOption) {
    const next = !p.has_video
    setPlaylists(prev => prev.map(x => (x.id === p.id ? { ...x, has_video: next } : x)))
    if (next) {
      await fetch(`/api/playlists/${p.id}/items`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ video_id: videoId, title, author, length_seconds: lengthSeconds }),
      })
    } else {
      await fetch(`/api/playlists/${p.id}/items/${videoId}`, { method: 'DELETE' })
    }
  }

  async function createAndAdd() {
    const t = newTitle.trim()
    if (!t) return
    const res = await fetch('/api/playlists', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: t }),
    })
    if (!res.ok) return
    const { id } = await res.json()
    await fetch(`/api/playlists/${id}/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ video_id: videoId, title, author, length_seconds: lengthSeconds }),
    })
    setPlaylists(prev => [{ id, title: t, has_video: true }, ...prev])
    setCreating(false); setNewTitle('')
  }

  return (
    <div className="relative" ref={ref}>
      {rail ? (
        <button
          onClick={() => setOpen(o => !o)}
          aria-label="Save to playlist"
          title="Save to playlist"
          className="flex flex-col items-center gap-1 text-white"
        >
          <span className="flex items-center justify-center w-11 h-11 rounded-full bg-black/40 hover:bg-black/60">
            <ListPlus size={24} />
          </span>
          <span className="text-xs font-medium">Playlist</span>
        </button>
      ) : (
        <button
          onClick={() => setOpen(o => !o)}
          aria-label="Save to playlist"
          title="Save to playlist"
          className="flex items-center gap-2 rounded-full bg-yt-bg-hover px-4 py-2 text-sm font-medium text-yt-text transition-colors hover:bg-yt-border"
        >
          <ListPlus size={16} /> Playlist
        </button>
      )}

      {open && (
        <div className={`absolute z-50 w-64 overflow-hidden rounded-xl bg-yt-bg-card shadow-2xl ${rail ? 'bottom-full right-0 mb-2' : 'right-0 top-full mt-2'}`}>
          <p className="border-b border-yt-border px-4 py-2.5 text-sm font-medium text-yt-text">Save to playlist</p>
          <div className="max-h-64 overflow-y-auto py-1">
            {playlists.map(p => (
              <button
                key={p.id}
                onClick={() => toggle(p)}
                className="flex w-full items-center gap-3 px-4 py-2 text-left text-sm text-yt-text hover:bg-yt-bg-hover"
              >
                <span className={`flex h-4 w-4 items-center justify-center rounded-sm border ${p.has_video ? 'border-yt-text bg-yt-text' : 'border-yt-text-muted'}`}>
                  {p.has_video && <Check size={12} className="text-yt-bg" />}
                </span>
                <span className="flex-1 truncate">{p.title}</span>
              </button>
            ))}
            {!playlists.length && <p className="px-4 py-3 text-xs text-yt-text-muted">No playlists yet.</p>}
          </div>
          <div className="border-t border-yt-border p-2">
            {creating ? (
              <div className="flex items-center gap-2">
                <input
                  autoFocus
                  value={newTitle}
                  onChange={e => setNewTitle(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && createAndAdd()}
                  placeholder="New playlist"
                  className="min-w-0 flex-1 rounded-lg border border-yt-border bg-yt-bg-input px-2.5 py-1.5 text-sm text-yt-text outline-none focus:border-blue-500"
                />
                <button onClick={createAndAdd} className="rounded-full bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-500">Add</button>
              </div>
            ) : (
              <button
                onClick={() => setCreating(true)}
                className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-sm text-yt-text hover:bg-yt-bg-hover"
              >
                <Plus size={16} /> Create new playlist
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
