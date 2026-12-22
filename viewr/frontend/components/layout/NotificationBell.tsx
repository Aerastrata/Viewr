'use client'

import { useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { Bell } from 'lucide-react'
import { getBestThumbnail } from '@/lib/utils'
import type { Video } from '@/lib/types'

// Topbar notification bell: shows recent uploads from subscribed channels whose
// per-channel bell isn't set to 'none'. A blue dot marks videos published since
// the profile last opened the dropdown; opening it clears the dot (mark-seen).
export function NotificationBell() {
  const [open, setOpen] = useState(false)
  const [videos, setVideos] = useState<Video[]>([])
  const [unseen, setUnseen] = useState(0)
  const [loaded, setLoaded] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)

  // Initial fetch so the blue dot reflects unseen videos before the menu opens.
  useEffect(() => {
    let alive = true
    fetch('/api/notifications')
      .then(r => r.json())
      .then((d: { videos: Video[]; unseenCount: number }) => {
        if (!alive) return
        setVideos(Array.isArray(d.videos) ? d.videos : [])
        setUnseen(d.unseenCount ?? 0)
        setLoaded(true)
      })
      .catch(() => alive && setLoaded(true))
    return () => {
      alive = false
    }
  }, [])

  // Close on outside click.
  useEffect(() => {
    if (!open) return
    function onClick(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [open])

  function toggle() {
    const next = !open
    setOpen(next)
    if (next && unseen > 0) {
      setUnseen(0)
      fetch('/api/notifications', { method: 'POST' }).catch(() => {})
    }
  }

  return (
    <div ref={wrapRef} className="relative">
      <button
        onClick={toggle}
        className="relative p-2 rounded-full hover:bg-yt-bg-hover text-yt-text-muted hover:text-yt-text"
        aria-label="Notifications"
      >
        <Bell size={20} />
        {unseen > 0 && (
          <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-yt-accent ring-2 ring-yt-bg" />
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 sm:w-96 max-h-[70vh] overflow-y-auto rounded-xl bg-yt-bg-card shadow-2xl z-50">
          <div className="px-4 py-3">
            <h3 className="text-yt-text font-semibold">Notifications</h3>
          </div>
          {!loaded && <p className="px-4 py-6 text-center text-yt-text-muted text-sm">Loading…</p>}
          {loaded && videos.length === 0 && (
            <p className="px-4 py-6 text-center text-yt-text-muted text-sm">No new notifications.</p>
          )}
          {videos.map(v => (
            <Link
              key={v.videoId}
              href={`/watch?v=${v.videoId}`}
              onClick={() => setOpen(false)}
              className="flex gap-3 px-4 py-2.5 hover:bg-yt-bg-hover"
            >
              <div className="relative h-14 w-24 flex-shrink-0 overflow-hidden rounded-lg bg-yt-bg-hover">
                <Image
                  src={getBestThumbnail(v.videoThumbnails, 320)}
                  alt=""
                  fill
                  className="object-cover"
                  sizes="96px"
                />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-yt-text text-sm line-clamp-2">{v.title}</p>
                <p className="mt-0.5 text-yt-text-muted text-xs">
                  {v.author}
                  {v.publishedText ? ` · ${v.publishedText}` : ''}
                </p>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
