'use client'

import { useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { ListVideo, Plus, Lock, Globe, Trash2 } from 'lucide-react'
import { toImageProxy } from '@/lib/utils'

export interface PlaylistRow {
  id: number
  title: string
  visibility: 'private' | 'public'
  item_count: number
  cover_video_id: string | null
}

export function PlaylistGrid({ initial }: { initial: PlaylistRow[] }) {
  const [playlists, setPlaylists] = useState(initial)
  const [creating, setCreating] = useState(false)
  const [title, setTitle] = useState('')
  const [visibility, setVisibility] = useState<'private' | 'public'>('private')

  async function create() {
    const trimmed = title.trim()
    if (!trimmed) return
    const res = await fetch('/api/playlists', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: trimmed, visibility }),
    })
    if (res.ok) {
      const { id } = await res.json()
      setPlaylists(prev => [
        { id, title: trimmed, visibility, item_count: 0, cover_video_id: null },
        ...prev,
      ])
      setTitle(''); setVisibility('private'); setCreating(false)
    }
  }

  async function remove(id: number) {
    setPlaylists(prev => prev.filter(p => p.id !== id))
    await fetch(`/api/playlists/${id}`, { method: 'DELETE' })
  }

  return (
    <>
      <button
        onClick={() => setCreating(true)}
        className="mb-6 flex items-center gap-2 rounded-full bg-yt-bg-hover px-4 py-2 text-sm font-medium text-yt-text hover:bg-yt-border"
      >
        <Plus size={16} /> New playlist
      </button>

      {playlists.length ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
          {playlists.map(p => (
            <div key={p.id} className="group relative">
              <Link href={`/playlist/${p.id}`} className="flex flex-col gap-2">
                <div className="relative aspect-video rounded-xl overflow-hidden bg-yt-bg-card">
                  {p.cover_video_id ? (
                    <Image
                      src={toImageProxy(`/vi/${p.cover_video_id}/mqdefault.jpg?host=i.ytimg.com`)}
                      alt={p.title}
                      fill
                      className="object-cover"
                      sizes="(max-width: 640px) 50vw, 20vw"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-yt-text-muted">
                      <ListVideo size={32} />
                    </div>
                  )}
                  <span className="absolute bottom-1 right-1 flex items-center gap-1 rounded bg-black/80 px-1.5 py-0.5 text-xs text-white">
                    <ListVideo size={12} /> {p.item_count}
                  </span>
                </div>
                <div className="min-w-0">
                  <p className="text-yt-text text-sm font-medium line-clamp-2">{p.title}</p>
                  <p className="flex items-center gap-1 text-yt-text-muted text-xs mt-0.5">
                    {p.visibility === 'public' ? <Globe size={12} /> : <Lock size={12} />}
                    {p.visibility === 'public' ? 'Public' : 'Private'}
                  </p>
                </div>
              </Link>
              <button
                onClick={() => remove(p.id)}
                className="absolute top-1 right-1 rounded-full bg-black/70 p-1.5 text-white opacity-0 transition-opacity hover:bg-black/90 group-hover:opacity-100"
                aria-label="Delete playlist"
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-yt-text-muted text-sm py-12 text-center">No playlists yet.</p>
      )}

      {creating && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4" onClick={() => setCreating(false)}>
          <div className="w-full max-w-sm rounded-2xl border border-yt-border bg-yt-bg-card p-5" onClick={e => e.stopPropagation()}>
            <h3 className="mb-4 font-medium text-yt-text">New playlist</h3>
            <input
              autoFocus
              value={title}
              onChange={e => setTitle(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && create()}
              placeholder="Playlist title"
              className="mb-3 w-full rounded-lg border border-yt-border bg-yt-bg-input px-3 py-2 text-sm text-yt-text outline-none focus:border-blue-500"
            />
            <select
              value={visibility}
              onChange={e => setVisibility(e.target.value as 'private' | 'public')}
              className="mb-4 w-full rounded-lg border border-yt-border bg-yt-bg-input px-3 py-2 text-sm text-yt-text outline-none focus:border-blue-500"
            >
              <option value="private">Private</option>
              <option value="public">Public</option>
            </select>
            <div className="flex justify-end gap-2">
              <button onClick={() => setCreating(false)} className="rounded-full px-4 py-2 text-sm text-yt-text hover:bg-yt-bg-hover">Cancel</button>
              <button onClick={create} className="rounded-full bg-blue-600 px-5 py-2 text-sm font-medium text-white hover:bg-blue-500">Create</button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
