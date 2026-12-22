'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Home, PlaySquare, History, Clock, ThumbsUp, Compass, ListVideo, Film } from 'lucide-react'
import { cn } from '@/lib/utils'

const NAV = [
  { href: '/',             icon: Home,        label: 'Home' },
  { href: '/shorts',       icon: Film,        label: 'Shorts' },
  { href: '/subscriptions',icon: PlaySquare,  label: 'Subscriptions' },
  { href: '/history',      icon: History,     label: 'History' },
  { href: '/watch-later',  icon: Clock,       label: 'Watch later' },
  { href: '/liked',        icon: ThumbsUp,    label: 'Liked videos' },
  { href: '/playlists',    icon: ListVideo,   label: 'Playlists' },
  { href: '/trending',     icon: Compass,     label: 'Explore' },
]

interface SidebarProps {
  collapsed?: boolean
  className?: string
}

export function Sidebar({ collapsed = false, className }: SidebarProps) {
  const pathname = usePathname()

  return (
    <aside
      className={cn(
        'fixed left-0 top-14 bottom-0 z-30 flex flex-col gap-1 py-3 overflow-y-auto',
        'bg-yt-bg transition-all duration-200',
        collapsed ? 'w-16' : 'w-56',
        className,
      )}
    >
      {NAV.map(({ href, icon: Icon, label }) => {
        const active = pathname === href
        return (
          <Link
            key={href}
            href={href}
            className={cn(
              'flex items-center gap-4 mx-2 px-3 py-2 rounded-lg transition-colors',
              'text-sm font-medium',
              active
                ? 'bg-yt-bg-hover text-yt-text'
                : 'text-yt-text-muted hover:bg-yt-bg-hover hover:text-yt-text',
            )}
            title={collapsed ? label : undefined}
          >
            <Icon size={20} className="flex-shrink-0" />
            {!collapsed && <span className="whitespace-nowrap">{label}</span>}
          </Link>
        )
      })}
    </aside>
  )
}
