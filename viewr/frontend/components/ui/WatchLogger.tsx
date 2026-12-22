'use client'

import { useEffect, useRef } from 'react'
import { getProfileId } from '@/lib/profile'
import { WATCH_EVENT, type WatchedDetail } from '@/lib/watch-signal'

interface Props {
  videoId: string
  title: string
  description: string
  channel: string
}

/**
 * Logs the view to the rec engine — but only once the player reports meaningful
 * playback (via the WATCH_EVENT), not on mount. A page that merely flashed open
 * (autoplay, prefetch, a quick bounce) never reaches the threshold and is never
 * logged, so phantom views stop entering the taste history.
 */
export function WatchLogger({ videoId, title, description, channel }: Props) {
  const logged = useRef(false)

  useEffect(() => {
    logged.current = false
    const onWatched = (e: Event) => {
      const detail = (e as CustomEvent<WatchedDetail>).detail
      if (logged.current || detail?.videoId !== videoId) return
      logged.current = true
      fetch('/api/recommendations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          video_id: videoId,
          title,
          description: description.slice(0, 500),
          channel,
          profile_id: getProfileId(),
        }),
      }).catch(() => {}) // best-effort
    }
    window.addEventListener(WATCH_EVENT, onWatched)
    return () => window.removeEventListener(WATCH_EVENT, onWatched)
  }, [videoId, title, description, channel])

  return null
}
