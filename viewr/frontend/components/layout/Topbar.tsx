'use client'

import Link from 'next/link'
import { Search, Menu } from 'lucide-react'
import { cn } from '@/lib/utils'
import { AccountMenu } from './AccountMenu'
import { NotificationBell } from './NotificationBell'
import { SearchBar } from './SearchBar'
import { BrandWordmark } from '@/components/ui/Logo'

interface TopbarProps {
  onMenuToggle?: () => void
  className?: string
}

export function Topbar({ onMenuToggle, className }: TopbarProps) {
  return (
    <header
      className={cn(
        'fixed top-0 left-0 right-0 z-40 h-14 flex items-center gap-4 px-4',
        'bg-yt-bg',
        className,
      )}
    >
      {/* Logo + menu */}
      <div className="flex items-center gap-2 flex-shrink-0">
        <button
          onClick={onMenuToggle}
          className="p-2 rounded-full hover:bg-yt-bg-hover text-yt-text hidden sm:flex"
          aria-label="Toggle sidebar"
        >
          <Menu size={20} />
        </button>
        <Link href="/" className="flex items-center">
          <BrandWordmark size={24} textClassName="text-xl" />
        </Link>
      </div>

      {/* Search — desktop only; mobile uses /search page via BottomNav. */}
      <SearchBar className="hidden sm:flex flex-1 max-w-2xl mx-auto" />

      {/* Right icons */}
      <div className="flex items-center gap-1 flex-shrink-0 ml-auto sm:ml-0">
        {/* Mobile: search icon navigates to /search page */}
        <Link href="/search" className="p-2 rounded-full hover:bg-yt-bg-hover text-yt-text-muted hover:text-yt-text sm:hidden" aria-label="Search">
          <Search size={20} />
        </Link>
        <NotificationBell />
        <AccountMenu />
      </div>
    </header>
  )
}
