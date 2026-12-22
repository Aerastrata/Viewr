'use client'

import { useEffect, useRef, useState, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowLeft, Play, Pause, Volume2, VolumeX } from 'lucide-react'
import type videojs from 'video.js'
import { formatDuration } from '@/lib/utils'
import { createWatchedSignal } from '@/lib/watch-signal'

let vjsLoaded = false
let vjs: typeof videojs | null = null

async function loadVideoJs() {
  if (vjsLoaded) return vjs
  const mod = await import('video.js')
  vjs = mod.default
  vjsLoaded = true
  return vjs
}

interface Props {
  videoId: string
  title: string
  author: string
  /** Manifest source: DASH (application/dash+xml) or HLS (application/x-mpegURL). */
  src?: string
  type?: string
  poster?: string
}

const HIDE_DELAY = 4000 // ms before overlay auto-hides

export function TVPlayerClient({ videoId, title, author, src, type, poster }: Props) {
  const router = useRouter()
  const containerRef = useRef<HTMLDivElement>(null)
  const playerRef = useRef<ReturnType<typeof videojs> | null>(null)
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const [showOverlay, setShowOverlay] = useState(true)
  const [playing, setPlaying]         = useState(false)
  const [muted, setMuted]             = useState(false)
  const [progress, setProgress]       = useState(0)   // 0–1
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration]       = useState(0)

  const showControls = useCallback(() => {
    setShowOverlay(true)
    if (hideTimer.current) clearTimeout(hideTimer.current)
    hideTimer.current = setTimeout(() => setShowOverlay(false), HIDE_DELAY)
  }, [])

  // Initialise the Video.js engine (handles DASH/HLS via VHS)
  useEffect(() => {
    if (!src) return

    loadVideoJs().then(videojs => {
      if (!videojs || !containerRef.current) return

      const videoEl = document.createElement('video')
      videoEl.className = 'video-js w-full h-full'
      containerRef.current.innerHTML = ''
      containerRef.current.appendChild(videoEl)

      const player = videojs(videoEl, {
        controls: false,
        autoplay: true,
        preload: 'auto',
        poster,
        sources: [{ src, type }],
        html5: { vhs: { overrideNative: true } },
      })
      playerRef.current = player

      player.on('play', () => setPlaying(true))
      player.on('pause', () => setPlaying(false))
      player.on('volumechange', () => setMuted(player.muted() ?? false))
      player.on('loadedmetadata', () => setDuration(player.duration() ?? 0))
      // Records a genuine view only once real playback crosses the threshold.
      const signalWatched = createWatchedSignal(videoId)
      player.on('timeupdate', () => {
        const t = player.currentTime() ?? 0
        const d = player.duration() ?? 0
        setCurrentTime(t)
        setDuration(d)
        setProgress(d ? t / d : 0)
        signalWatched(t, d)
      })

      if (!document.querySelector('link[href*="video.js"]')) {
        const link = document.createElement('link')
        link.rel = 'stylesheet'
        link.href = 'https://unpkg.com/video.js@8/dist/video-js.min.css'
        document.head.appendChild(link)
      }
    })

    return () => {
      if (playerRef.current) {
        playerRef.current.dispose()
        playerRef.current = null
      }
    }
  }, [src, type, poster, videoId])

  // Keyboard handler — controls the player
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const p = playerRef.current
      if (!p) return

      showControls()

      switch (e.key) {
        case ' ':
        case 'Enter':
          e.preventDefault()
          p.paused() ? p.play() : p.pause()
          break
        case 'ArrowRight':
          e.preventDefault()
          p.currentTime(Math.min(p.duration() ?? 0, (p.currentTime() ?? 0) + 10))
          break
        case 'ArrowLeft':
          e.preventDefault()
          p.currentTime(Math.max(0, (p.currentTime() ?? 0) - 10))
          break
        case 'ArrowUp':
          e.preventDefault()
          p.volume(Math.min(1, (p.volume() ?? 0) + 0.1))
          break
        case 'ArrowDown':
          e.preventDefault()
          p.volume(Math.max(0, (p.volume() ?? 0) - 0.1))
          break
        case 'Escape':
        case 'Backspace':
          e.preventDefault()
          router.back()
          break
        case 'm':
        case 'M':
          p.muted(!p.muted())
          break
      }
    }

    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [router, showControls])

  // Auto-show overlay on mount, then hide
  useEffect(() => {
    showControls()
    return () => { if (hideTimer.current) clearTimeout(hideTimer.current) }
  }, [showControls])

  const togglePlay = () => {
    const p = playerRef.current
    if (!p) return
    p.paused() ? p.play() : p.pause()
  }

  const toggleMute = () => {
    const p = playerRef.current
    if (!p) return
    p.muted(!p.muted())
  }

  return (
    <div
      className="relative w-screen h-screen bg-black overflow-hidden cursor-none"
      onMouseMove={showControls}
      onClick={showControls}
    >
      {/* Video.js engine mounts here */}
      <div ref={containerRef} className="w-full h-full [&_video]:w-full [&_video]:h-full [&_video]:object-contain" />

      {/* Overlay */}
      <div
        className={[
          'absolute inset-0 flex flex-col justify-between',
          'transition-opacity duration-500',
          showOverlay ? 'opacity-100' : 'opacity-0 pointer-events-none',
        ].join(' ')}
      >
        {/* Top gradient + info */}
        <div className="bg-gradient-to-b from-black/90 to-transparent px-16 pt-12 pb-24">
          <button
            onClick={() => router.back()}
            className="flex items-center gap-3 text-white/80 hover:text-white focus:text-white focus:ring-4 focus:ring-white rounded-xl px-3 py-2 outline-none text-2xl font-medium mb-6 transition-colors"
          >
            <ArrowLeft size={32} />
            Back
          </button>
          <h1 className="text-white text-4xl font-bold leading-tight line-clamp-2">{title}</h1>
          <p className="text-white/60 text-2xl mt-2">{author}</p>
        </div>

        {/* Bottom gradient + controls */}
        <div className="bg-gradient-to-t from-black/90 to-transparent px-16 pb-12 pt-24">
          {/* Progress bar */}
          <div className="w-full h-1.5 bg-white/20 rounded-full mb-6 overflow-hidden">
            <div
              className="h-full bg-yt-accent rounded-full transition-all duration-500"
              style={{ width: `${progress * 100}%` }}
            />
          </div>

          {/* Time + play/mute icons */}
          <div className="flex items-center gap-6 text-white">
            <button
              onClick={togglePlay}
              className="focus:ring-4 focus:ring-white rounded-full p-2 outline-none"
            >
              {playing ? <Pause size={36} /> : <Play size={36} />}
            </button>
            <span className="text-xl tabular-nums">
              {formatDuration(Math.floor(currentTime))} / {formatDuration(Math.floor(duration))}
            </span>
            <button
              onClick={toggleMute}
              className="ml-auto focus:ring-4 focus:ring-white rounded-full p-2 outline-none"
            >
              {muted ? <VolumeX size={32} /> : <Volume2 size={32} />}
            </button>
          </div>

          <p className="text-white/30 text-lg mt-4">
            ← → seek 10s &nbsp;·&nbsp; ↑ ↓ volume &nbsp;·&nbsp; Space pause &nbsp;·&nbsp; M mute &nbsp;·&nbsp; Esc back
          </p>
        </div>
      </div>
    </div>
  )
}
