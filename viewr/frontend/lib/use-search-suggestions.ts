'use client'

import { useEffect, useState } from 'react'

/**
 * Debounced search-autocomplete. Returns the current suggestion list for
 * `query`, refetched (after a short debounce) whenever it changes while
 * `enabled` is true. Returns [] for a blank query or when disabled, so the
 * caller can hide the dropdown without extra checks.
 */
export function useSearchSuggestions(query: string, enabled: boolean): string[] {
  const [suggestions, setSuggestions] = useState<string[]>([])

  useEffect(() => {
    const q = query.trim()
    if (!enabled || !q) {
      setSuggestions([])
      return
    }
    let alive = true
    const t = setTimeout(() => {
      fetch(`/api/search/suggestions?q=${encodeURIComponent(q)}`)
        .then(r => (r.ok ? r.json() : { suggestions: [] }))
        .then((d: { suggestions?: string[] }) => { if (alive) setSuggestions(d.suggestions ?? []) })
        .catch(() => { if (alive) setSuggestions([]) })
    }, 120)
    return () => { alive = false; clearTimeout(t) }
  }, [query, enabled])

  return suggestions
}
