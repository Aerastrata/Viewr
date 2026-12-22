'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft, Search, Home } from 'lucide-react'
import { BrandWordmark } from '@/components/ui/Logo'

interface Props {
  showBack?: boolean
  title?: string
}

export function TVNav({ showBack, title }: Props) {
  const router = useRouter()

  return (
    <header
      data-tv-row={0}
      className="flex items-center gap-6 px-16 py-6 bg-gradient-to-b from-black/80 to-transparent fixed top-0 left-0 right-0 z-10"
    >
      {showBack ? (
        <button
          data-tv-item
          tabIndex={0}
          onClick={() => router.back()}
          className="flex items-center gap-2 text-white/80 hover:text-white focus:text-white focus:ring-4 focus:ring-white rounded-xl px-3 py-2 outline-none text-xl font-medium transition-colors"
          aria-label="Go back"
        >
          <ArrowLeft size={28} />
          Back
        </button>
      ) : (
        <>
          <Link
            href="/tv"
            data-tv-item
            tabIndex={0}
            className="flex items-center gap-1 outline-none focus:ring-4 focus:ring-white rounded-xl px-2 py-1"
          >
            <BrandWordmark size={36} textClassName="text-3xl" />
          </Link>

          <Link
            href="/tv"
            data-tv-item
            tabIndex={0}
            className="flex items-center gap-2 text-white/70 hover:text-white focus:text-white focus:ring-4 focus:ring-white rounded-xl px-3 py-2 outline-none text-xl transition-colors"
          >
            <Home size={24} />
            Home
          </Link>

          <Link
            href="/tv/search"
            data-tv-item
            tabIndex={0}
            className="flex items-center gap-2 text-white/70 hover:text-white focus:text-white focus:ring-4 focus:ring-white rounded-xl px-3 py-2 outline-none text-xl transition-colors"
          >
            <Search size={24} />
            Search
          </Link>
        </>
      )}

      {title && (
        <span className="text-white/60 text-xl ml-4 truncate">{title}</span>
      )}
    </header>
  )
}
