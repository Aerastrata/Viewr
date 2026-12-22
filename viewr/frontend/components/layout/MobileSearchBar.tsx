'use client'

import { SearchBar } from './SearchBar'

export function MobileSearchBar({ initialQuery }: { initialQuery: string }) {
  return (
    <SearchBar
      className="mb-4 sm:hidden"
      initialQuery={initialQuery}
      autoFocus={!initialQuery}
    />
  )
}
