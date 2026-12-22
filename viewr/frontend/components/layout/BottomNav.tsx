'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Home, Search, Film, PlaySquare, Library } from 'lucide-react'
import { cn } from '@/lib/utils'

const NAV = [
  { href: '/',             icon: Home,       label: 'Home' },
  { href: '/shorts',       icon: Film,       label: 'Shorts' },
  { href: '/search',       icon: Search,     label: 'Search' },
  { href: '/subscriptions',icon: PlaySquare, label: 'Subscriptions' },
  { href: '/library',      icon: Library,    label: 'Library' },
]

export function BottomNav() {
  const pathname = usePathname()

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-40 h-16 flex items-center bg-yt-bg border-t border-yt-border sm:hidden">
      {NAV.map(({ href, icon: Icon, label }) => {
        const active = pathname === href
        return (
          <Link
            key={href}
            href={href}
            className={cn(
              'flex-1 flex flex-col items-center justify-center gap-0.5 py-2',
              'text-xs transition-colors',
              active ? 'text-yt-text' : 'text-yt-text-muted',
            )}
          >
            <Icon size={22} strokeWidth={active ? 2.5 : 1.5} />
            <span>{label}</span>
          </Link>
        )
      })}
    </nav>
  )
}
