'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Search, Mic, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useSearchSuggestions } from '@/lib/use-search-suggestions'
import { useVoiceSearch } from '@/lib/use-voice-search'

interface SearchBarProps {
  className?: string
  initialQuery?: string
  autoFocus?: boolean
}

/**
 * The site search field: a YouTube-style box with autocomplete suggestions, a
 * clear button, and voice search. Used by the desktop Topbar and the mobile
 * search page. Submitting (or picking a suggestion) navigates to /search?q=.
 */
export function SearchBar({ className, initialQuery = '', autoFocus = false }: SearchBarProps) {
  const [query, setQuery] = useState(initialQuery)
  const [focused, setFocused] = useState(false)
  // Index of the keyboard-highlighted suggestion (-1 = none / the typed query).
  const [active, setActive] = useState(-1)
  const inputRef = useRef<HTMLInputElement>(null)
  const router = useRouter()
  const suggestions = useSearchSuggestions(query, focused)
  const showDropdown = focused && suggestions.length > 0
  const voice = useVoiceSearch(text => { setQuery(text); submit(text) })

  // Reset the highlight whenever the suggestion list changes.
  useEffect(() => { setActive(-1) }, [suggestions])

  function submit(value: string) {
    const q = value.trim()
    if (!q) return
    setFocused(false)
    setActive(-1)
    inputRef.current?.blur()
    router.push(`/search?q=${encodeURIComponent(q)}`)
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    submit(active >= 0 && suggestions[active] ? suggestions[active] : query)
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (!showDropdown) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive(i => Math.min(i + 1, suggestions.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive(i => Math.max(i - 1, -1))
    } else if (e.key === 'Escape') {
      setActive(-1)
      inputRef.current?.blur()
    }
  }

  return (
    <div className={cn('flex items-center gap-3', className)}>
      <div className="relative flex flex-1 min-w-0">
        <form onSubmit={onSubmit} className="flex flex-1 min-w-0">
          <div
            className={cn(
              'flex flex-1 items-center rounded-l-full border overflow-hidden transition-colors bg-yt-bg-input min-w-0',
              focused ? 'border-blue-500' : 'border-yt-border',
            )}
          >
            <input
              ref={inputRef}
              // type="text" (not "search") so the browser doesn't render its own
              // native clear "X"; we draw a matching lucide one below instead.
              type="text"
              value={query}
              onChange={e => setQuery(e.target.value)}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              onKeyDown={onKeyDown}
              placeholder="Search"
              autoFocus={autoFocus}
              aria-label="Search"
              autoComplete="off"
              className="flex-1 bg-transparent px-4 py-2 text-yt-text placeholder:text-yt-text-muted text-sm outline-none min-w-0"
            />
            {query && (
              <button
                type="button"
                // Mousedown (not click) so it fires before the input blurs.
                onMouseDown={e => { e.preventDefault(); setQuery(''); inputRef.current?.focus() }}
                className="grid place-items-center px-3 text-yt-text-muted hover:text-yt-text flex-shrink-0"
                aria-label="Clear search"
                tabIndex={-1}
              >
                <X size={18} />
              </button>
            )}
          </div>
          <button
            type="submit"
            className="px-5 border border-l-0 border-yt-border bg-yt-bg-hover hover:bg-yt-bg rounded-r-full text-yt-text transition-colors flex-shrink-0"
            aria-label="Search"
          >
            <Search size={18} />
          </button>
        </form>

        {showDropdown && (
          <ul className="absolute top-full left-0 right-0 mt-1 py-2 rounded-lg border border-yt-border bg-yt-bg-card shadow-lg z-50 overflow-hidden">
            {suggestions.map((s, i) => (
              <li key={s}>
                <button
                  type="button"
                  onMouseEnter={() => setActive(i)}
                  onMouseDown={e => { e.preventDefault(); submit(s) }}
                  className={cn(
                    'flex w-full items-center gap-4 px-4 py-1.5 text-left text-sm text-yt-text',
                    i === active ? 'bg-yt-bg-hover' : 'hover:bg-yt-bg-hover',
                  )}
                >
                  <Search size={16} className="flex-shrink-0 text-yt-text-muted" />
                  <span className="truncate">{s}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {voice.supported && (
        <button
          type="button"
          onClick={voice.start}
          className={cn(
            'grid h-10 w-10 flex-shrink-0 place-items-center rounded-full text-yt-text transition-colors',
            voice.listening ? 'bg-red-600 text-white' : 'bg-yt-bg-hover hover:bg-yt-bg-card',
          )}
          aria-label="Voice search"
        >
          <Mic size={20} />
        </button>
      )}
    </div>
  )
}
