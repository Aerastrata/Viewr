'use client'

import { useEffect, useRef, useState } from 'react'
import { usePathname, useSearchParams } from 'next/navigation'

// A thin blue progress bar pinned to the top of the viewport that appears the
// moment an internal navigation starts and completes once the new route paints.
// Dense pages take a beat to render; this makes that beat feel intentional
// rather than laggy. Self-contained — no external dependency.
export function TopLoader() {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [progress, setProgress] = useState(0) // 0 ⇒ hidden

  const activeRef = useRef(false)
  const trickleRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const hideRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const safetyRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  function clearTimers() {
    if (trickleRef.current) { clearInterval(trickleRef.current); trickleRef.current = null }
    if (safetyRef.current) { clearTimeout(safetyRef.current); safetyRef.current = null }
  }

  function start() {
    if (activeRef.current) return
    activeRef.current = true
    if (hideRef.current) { clearTimeout(hideRef.current); hideRef.current = null }
    setProgress(8)
    // Creep toward 90%, slowing as it approaches so it never "finishes" early.
    trickleRef.current = setInterval(() => {
      setProgress(p => (p >= 90 ? p : Math.min(90, p + (90 - p) * 0.08 + 0.4)))
    }, 200)
    // Safety net: if a navigation never reports completion, retire the bar.
    safetyRef.current = setTimeout(done, 10000)
  }

  function done() {
    if (!activeRef.current) return
    activeRef.current = false
    clearTimers()
    setProgress(100)
    hideRef.current = setTimeout(() => setProgress(0), 300)
  }

  // Complete the bar whenever the path or query string finishes changing.
  const firstRender = useRef(true)
  useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return }
    done()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, searchParams])

  // Begin the bar on internal link clicks and programmatic router navigations.
  useEffect(() => {
    function isInternalNav(a: HTMLAnchorElement, e: MouseEvent): boolean {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return false
      if (a.target && a.target !== '_self') return false
      if (a.hasAttribute('download')) return false
      let url: URL
      try { url = new URL(a.href) } catch { return false }
      if (url.origin !== location.origin) return false
      // Hash-only / no-op links don't trigger a route change.
      return !(url.pathname === location.pathname && url.search === location.search)
    }

    function onClick(e: MouseEvent) {
      const a = (e.target as Element | null)?.closest('a')
      if (a && isInternalNav(a as HTMLAnchorElement, e)) start()
    }

    document.addEventListener('click', onClick)

    // router.push / router.replace funnel through the History API.
    const origPush = history.pushState
    history.pushState = function (this: History, ...args: Parameters<History['pushState']>) {
      start()
      return origPush.apply(this, args)
    }

    return () => {
      document.removeEventListener('click', onClick)
      history.pushState = origPush
      clearTimers()
      if (hideRef.current) clearTimeout(hideRef.current)
    }
  }, [])

  if (progress === 0) return null
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[100] h-0.5">
      <div
        className="h-full bg-yt-accent shadow-[0_0_10px_rgba(59,130,246,0.7)] transition-[width] duration-200 ease-out"
        style={{ width: `${progress}%` }}
      />
    </div>
  )
}
