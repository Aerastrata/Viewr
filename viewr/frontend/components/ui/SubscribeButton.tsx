'use client'

import { useEffect, useRef, useState } from 'react'
import { Check, Bell, BellRing, BellOff, ChevronDown, Trash2 } from 'lucide-react'
import { cn } from '@/lib/utils'

export type NotifyLevel = 'all' | 'personalized' | 'none'

interface Props {
  channelId: string
  author: string
  avatar?: string
  initialSubscribed: boolean
  initialNotifyLevel?: NotifyLevel
  className?: string
}

// Bell icon shown on the pill for the active notification level — mirrors
// YouTube: full bell = all, plain bell = personalised, struck bell = none.
const LEVEL_ICON: Record<NotifyLevel, typeof Bell> = {
  all: BellRing,
  personalized: Bell,
  none: BellOff,
}

const LEVEL_OPTIONS: { level: NotifyLevel; label: string }[] = [
  { level: 'all', label: 'All' },
  { level: 'personalized', label: 'Personalised' },
  { level: 'none', label: 'None' },
]

export function SubscribeButton({
  channelId,
  author,
  avatar,
  initialSubscribed,
  initialNotifyLevel = 'all',
  className,
}: Props) {
  const [subscribed, setSubscribed] = useState(initialSubscribed)
  const [notifyLevel, setNotifyLevel] = useState<NotifyLevel>(initialNotifyLevel)
  const [busy, setBusy] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)

  // Close the bell dropdown on outside click.
  useEffect(() => {
    if (!menuOpen) return
    function onClick(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setMenuOpen(false)
    }
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [menuOpen])

  async function subscribe() {
    if (busy) return
    setSubscribed(true)
    setNotifyLevel('all')
    setBusy(true)
    try {
      await fetch('/api/subscriptions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ channel_id: channelId, author, avatar }),
      })
    } catch {
      setSubscribed(false) // revert on failure
    } finally {
      setBusy(false)
    }
  }

  async function unsubscribe() {
    if (busy) return
    setSubscribed(false)
    setMenuOpen(false)
    setBusy(true)
    try {
      await fetch(`/api/subscriptions/${channelId}`, { method: 'DELETE' })
    } catch {
      setSubscribed(true) // revert on failure
    } finally {
      setBusy(false)
    }
  }

  async function setLevel(level: NotifyLevel) {
    const prev = notifyLevel
    setNotifyLevel(level)
    setMenuOpen(false)
    try {
      await fetch(`/api/subscriptions/${channelId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ notifyLevel: level }),
      })
    } catch {
      setNotifyLevel(prev) // revert on failure
    }
  }

  if (!subscribed) {
    return (
      <button
        onClick={subscribe}
        disabled={busy}
        className={cn(
          'flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium transition-colors disabled:opacity-60',
          'bg-yt-text text-yt-bg hover:bg-yt-text/80',
          className,
        )}
      >
        Subscribe
      </button>
    )
  }

  const LevelIcon = LEVEL_ICON[notifyLevel]

  return (
    <div ref={wrapRef} className={cn('relative flex items-center gap-2', className)}>
      <button
        onClick={unsubscribe}
        disabled={busy}
        className="group flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium bg-yt-bg-hover hover:bg-yt-border text-yt-text transition-colors disabled:opacity-60"
      >
        <Check size={16} />
        <span className="group-hover:hidden">Subscribed</span>
        <span className="hidden group-hover:inline">Unsubscribe</span>
      </button>
      <button
        onClick={() => setMenuOpen(o => !o)}
        disabled={busy}
        aria-label="Notification settings"
        className="flex items-center gap-1 px-3 py-2 rounded-full text-sm font-medium bg-yt-bg-hover hover:bg-yt-border text-yt-text transition-colors disabled:opacity-60"
      >
        <LevelIcon size={18} />
        <ChevronDown size={14} className={cn('transition-transform', menuOpen && 'rotate-180')} />
      </button>

      {menuOpen && (
        <div className="absolute right-0 top-full mt-2 w-52 overflow-hidden rounded-xl bg-yt-bg-card shadow-2xl z-50 py-1">
          {LEVEL_OPTIONS.map(opt => {
            const Icon = LEVEL_ICON[opt.level]
            return (
              <button
                key={opt.level}
                onClick={() => setLevel(opt.level)}
                className={cn(
                  'flex w-full items-center gap-3 px-4 py-2.5 text-sm text-left hover:bg-yt-bg-hover',
                  notifyLevel === opt.level ? 'text-yt-text' : 'text-yt-text-muted',
                )}
              >
                <Icon size={18} />
                <span className="flex-1">{opt.label}</span>
                {notifyLevel === opt.level && <Check size={16} />}
              </button>
            )
          })}
          <button
            onClick={unsubscribe}
            className="flex w-full items-center gap-3 px-4 py-2.5 text-sm text-left text-yt-text-muted hover:bg-yt-bg-hover hover:text-yt-text"
          >
            <Trash2 size={18} />
            <span>Unsubscribe</span>
          </button>
        </div>
      )}
    </div>
  )
}
