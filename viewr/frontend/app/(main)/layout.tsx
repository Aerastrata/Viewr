'use client'

import { Suspense, useState } from 'react'
import { Topbar } from '@/components/layout/Topbar'
import { Sidebar } from '@/components/layout/Sidebar'
import { BottomNav } from '@/components/layout/BottomNav'
import { TopLoader } from '@/components/layout/TopLoader'
import { cn } from '@/lib/utils'

export default function MainLayout({ children }: { children: React.ReactNode }) {
  const [collapsed, setCollapsed] = useState(false)

  return (
    <>
      <Suspense fallback={null}><TopLoader /></Suspense>
      <Topbar onMenuToggle={() => setCollapsed(c => !c)} />
      <Sidebar collapsed={collapsed} className="hidden sm:flex" />
      <main
        style={{ ['--sidebar' as string]: collapsed ? '4rem' : '14rem' }}
        className={cn(
          'min-h-screen pt-14 pb-16 sm:pb-0 transition-all duration-200',
          // No left margin on mobile — sidebar is hidden
          collapsed ? 'sm:ml-16' : 'sm:ml-56',
        )}
      >
        {children}
      </main>
      <BottomNav />
    </>
  )
}
