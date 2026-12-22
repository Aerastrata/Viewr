'use client'

import { useEffect } from 'react'

// Grouped keyboard shortcuts, mirroring YouTube's dialog but limited to the keys
// Viewr's player actually handles (see VideoPlayer onKeyDown) — no theatre /
// miniplayer / spherical / prev-next, which Viewr's player doesn't have.
const GROUPS: { title: string; items: { action: string; keys: string }[] }[] = [
  {
    title: 'Playback',
    items: [
      { action: 'Play or pause', keys: 'Space / K' },
      { action: 'Seek 5 seconds', keys: '← / →' },
      { action: 'Seek 10 seconds', keys: 'J / L' },
      { action: 'Seek to 0–90% of the video', keys: '0 – 9' },
      { action: 'Decrease playback rate', keys: '<' },
      { action: 'Increase playback rate', keys: '>' },
      { action: 'Previous frame (while paused)', keys: ',' },
      { action: 'Next frame (while paused)', keys: '.' },
    ],
  },
  {
    title: 'General',
    items: [
      { action: 'Volume up or down', keys: '↑ / ↓' },
      { action: 'Mute', keys: 'M' },
      { action: 'Fullscreen', keys: 'F' },
    ],
  },
]

export function ShortcutsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  // Esc closes, and lock body scroll while the dialog is up.
  useEffect(() => {
    if (!open) return
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Keyboard shortcuts"
    >
      <div
        className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-xl bg-yt-bg-card shadow-2xl"
        onClick={e => e.stopPropagation()}
      >
        <div className="px-6 pb-2 pt-5">
          <h2 className="text-xl font-semibold text-yt-text">Keyboard shortcuts</h2>
          <p className="mt-1 text-xs text-yt-text-muted">Available while a video is focused.</p>
        </div>

        <div className="grid gap-x-10 gap-y-6 px-6 py-4 sm:grid-cols-2">
          {GROUPS.map(group => (
            <div key={group.title}>
              <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-yt-text-muted">
                {group.title}
              </h3>
              <div className="space-y-1">
                {group.items.map(item => (
                  <div
                    key={item.action}
                    className="flex items-center justify-between gap-4 border-b border-yt-border/60 py-2 last:border-0"
                  >
                    <span className="text-sm text-yt-text">{item.action}</span>
                    <kbd className="shrink-0 rounded border border-yt-border bg-yt-bg-input px-2 py-0.5 text-xs text-yt-text-muted">
                      {item.keys}
                    </kbd>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="flex justify-end px-6 pb-5 pt-2">
          <button
            onClick={onClose}
            className="rounded-full px-4 py-1.5 text-sm font-medium text-blue-500 hover:bg-yt-bg-hover"
          >
            Dismiss
          </button>
        </div>
      </div>
    </div>
  )
}
