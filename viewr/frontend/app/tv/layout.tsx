'use client'

import { useTVNav } from '@/lib/hooks/useTVNav'

export default function TVLayout({ children }: { children: React.ReactNode }) {
  // Mount the global D-pad listener for the entire TV surface
  useTVNav()

  return (
    <div className="min-h-screen bg-black text-white overflow-x-hidden">
      {children}
    </div>
  )
}
