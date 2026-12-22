'use client'

import { useState, useRef, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { Search } from 'lucide-react'

export function TVSearchInput({ initialQuery }: { initialQuery: string }) {
  const [query, setQuery] = useState(initialQuery)
  const inputRef = useRef<HTMLInputElement>(null)
  const router = useRouter()

  // Auto-focus the input when arriving at the search page
  useEffect(() => { inputRef.current?.focus() }, [])

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (query.trim()) router.push(`/tv/search?q=${encodeURIComponent(query.trim())}`)
  }

  // Allow Escape to blur and return D-pad focus to results
  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Escape') inputRef.current?.blur()
  }

  return (
    <form onSubmit={handleSubmit} className="flex items-center gap-4 mb-12">
      <div className="flex flex-1 max-w-2xl rounded-2xl border-2 border-white/20 bg-white/10 focus-within:border-white overflow-hidden transition-colors">
        <input
          ref={inputRef}
          type="search"
          value={query}
          onChange={e => setQuery(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Search videos…"
          className="flex-1 bg-transparent px-6 py-4 text-white placeholder:text-white/40 text-2xl outline-none"
        />
      </div>
      <button
        type="submit"
        data-tv-item
        tabIndex={0}
        className="flex items-center gap-3 px-8 py-4 rounded-2xl bg-white/10 hover:bg-white/20 focus:bg-white focus:text-black focus:ring-4 focus:ring-white text-white text-2xl font-medium outline-none transition-colors"
      >
        <Search size={28} />
        Search
      </button>
    </form>
  )
}
