'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type videojs from 'video.js'
import {
  Play, Pause, Volume2, Volume1, VolumeX,
  Settings, Maximize, Minimize, Check, ChevronRight, ChevronLeft,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { createWatchedSignal } from '@/lib/watch-signal'

// Dynamically imported at runtime to avoid SSR issues
let vjsLoaded = false
let vjs: typeof videojs | null = null

async function loadVideoJs() {
  if (vjsLoaded) return vjs
  const mod = await import('video.js')
  vjs = mod.default
  vjsLoaded = true
  return vjs
}

interface VideoPlayerProps {
  /** Manifest source: DASH (application/dash+xml) or HLS (application/x-mpegURL). */
  src?: string
  type?: string
  poster?: string
  className?: string
  onEnded?: () => void
  /** Video being played — when set, playback position is persisted for resume. */
  videoId?: string
  /** Seconds to resume from once metadata loads (0 = start from the beginning). */
  startTime?: number
}

// A VHS quality level exposed via `player.tech().vhs.representations()`.
interface Representation {
  id: string
  height: number
  width: number
  bandwidth: number
  enabled: (on?: boolean) => boolean
}

interface QualityOption {
  height: number
  label: string
}

const PLAYBACK_RATES = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2]

function formatTime(s: number): string {
  if (!isFinite(s) || s < 0) s = 0
  s = Math.floor(s)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  const ss = String(sec).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`
}

export function VideoPlayer({ src, type, poster, className, onEnded, videoId, startTime }: VideoPlayerProps) {
  const wrapperRef = useRef<HTMLDivElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const playerRef = useRef<ReturnType<typeof videojs> | null>(null)
  const repsRef = useRef<Representation[]>([])
  const saveProgressRef = useRef<(() => void) | null>(null)
  const barRef = useRef<HTMLDivElement>(null)
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pinchStartRef = useRef<number | null>(null)
  const videoElRef = useRef<HTMLVideoElement | null>(null)
  const lastTapRef = useRef<{ t: number; x: number } | null>(null)
  const singleTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const [ready, setReady] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [current, setCurrent] = useState(0)
  const [duration, setDuration] = useState(0)
  const [buffered, setBuffered] = useState(0)
  const [volume, setVolume] = useState(1)
  const [muted, setMuted] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)
  const [controlsVisible, setControlsVisible] = useState(true)
  const [scrubbing, setScrubbing] = useState(false)
  const [hoverFrac, setHoverFrac] = useState<number | null>(null)
  // Touch devices have no hover to reveal controls, so a tap toggles them
  // instead of play/pause (play/pause lives on the centre button).
  const [coarse, setCoarse] = useState(false)
  // Fullscreen video fit: false = letterboxed (contain, keeps ratio with bars),
  // true = zoomed to fill the screen (cover). Toggled by pinch on touch.
  const [fill, setFill] = useState(false)

  const [qualities, setQualities] = useState<QualityOption[]>([])
  const [selectedQuality, setSelectedQuality] = useState(0) // 0 = Auto, else target height
  const [rate, setRate] = useState(1)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settingsView, setSettingsView] = useState<'main' | 'quality' | 'speed'>('main')

  // ── Player lifecycle ────────────────────────────────────────────────────
  useEffect(() => {
    if (!src) return

    let player: ReturnType<typeof videojs>
    let progressTimer: ReturnType<typeof setInterval> | undefined
    const onPageHide = () => saveProgressRef.current?.()
    window.addEventListener('pagehide', onPageHide)

    loadVideoJs().then(videojs => {
      if (!videojs || !containerRef.current) return

      const videoEl = document.createElement('video')
      videoEl.className = 'video-js vjs-fluid'
      videoEl.setAttribute('playsinline', '')
      // Letterbox by default (keep aspect ratio, bars on the sides). Set inline
      // so it beats the video.js CDN stylesheet, whose default would stretch.
      videoEl.style.objectFit = 'contain'
      videoElRef.current = videoEl
      containerRef.current.innerHTML = ''
      containerRef.current.appendChild(videoEl)

      player = videojs(videoEl, {
        controls: false,        // we render our own YouTube-style controls
        fluid: true,
        preload: 'auto',
        poster,
        sources: [{ src, type }],
        bigPlayButton: false,
        userActions: { hotkeys: false },
        html5: { vhs: { overrideNative: true } },
      })

      playerRef.current = player

      // ── Resume + progress persistence ──────────────────────────────────
      if (videoId) {
        if (startTime && startTime > 0) {
          player.one('loadedmetadata', () => {
            const dur = player.duration() ?? 0
            if (!dur || startTime < dur - 5) player.currentTime(startTime)
          })
        }

        const post = (payload: object) => {
          const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' })
          if (navigator.sendBeacon) navigator.sendBeacon('/api/progress', blob)
          else fetch('/api/progress', { method: 'POST', body: blob, keepalive: true }).catch(() => {})
        }

        saveProgressRef.current = () => {
          const pos = player.currentTime() ?? 0
          const dur = player.duration() ?? 0
          if (pos > 0) post({ video_id: videoId, position: pos, duration: dur })
        }

        progressTimer = setInterval(() => saveProgressRef.current?.(), 5000)
        player.on('pause', () => saveProgressRef.current?.())
        player.on('ended', () => post({ video_id: videoId, position: 0 }))
      }

      if (onEnded) player.on('ended', onEnded)

      // ── Drive React state off player events ────────────────────────────
      // Fires the "watched" signal once real playback crosses the threshold, so
      // WatchLogger only records genuine views (not mount/autoplay/prefetch).
      const signalWatched = createWatchedSignal(videoId)
      const syncTime = () => {
        const pos = player.currentTime() ?? 0
        setCurrent(pos)
        signalWatched(pos, player.duration() ?? 0)
        const buf = player.buffered()
        if (buf && buf.length) setBuffered(buf.end(buf.length - 1))
      }
      player.on('timeupdate', syncTime)
      player.on('progress', syncTime)
      player.on('durationchange', () => setDuration(player.duration() ?? 0))
      player.on('loadedmetadata', () => setDuration(player.duration() ?? 0))
      player.on('play', () => setPlaying(true))
      player.on('playing', () => setPlaying(true))
      player.on('pause', () => setPlaying(false))
      player.on('volumechange', () => {
        setVolume(player.volume() ?? 1)
        setMuted(player.muted() ?? false)
      })
      player.on('ratechange', () => setRate(player.playbackRate() ?? 1))
      player.ready(() => {
        setReady(true)
        setVolume(player.volume() ?? 1)
        setMuted(player.muted() ?? false)
      })

      // Once the manifest is parsed, expose quality levels; default to 1080p.
      const readReps = () => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const vhs = (player.tech(true) as any)?.vhs
        const reps: Representation[] = vhs?.representations?.() ?? []
        if (!reps.length) return
        repsRef.current = reps
        const seen = new Set<number>()
        const opts: QualityOption[] = []
        for (const r of [...reps].sort((a, b) => b.height - a.height)) {
          if (!r.height || seen.has(r.height)) continue
          seen.add(r.height)
          opts.push({ height: r.height, label: `${r.height}p` })
        }
        setQualities(opts)

        const heights = opts.map(o => o.height)
        const target = heights.includes(1080)
          ? 1080
          : heights.filter(h => h <= 1080).sort((a, b) => b - a)[0]
        if (target) {
          reps.forEach(r => r.enabled(r.height === target))
          setSelectedQuality(target)
        }
      }
      player.on('loadedmetadata', readReps)

      if (!document.querySelector('link[href*="video.js"]')) {
        const link = document.createElement('link')
        link.rel = 'stylesheet'
        link.href = 'https://unpkg.com/video.js@8/dist/video-js.min.css'
        document.head.appendChild(link)
      }
    })

    return () => {
      saveProgressRef.current?.()
      saveProgressRef.current = null
      if (progressTimer) clearInterval(progressTimer)
      window.removeEventListener('pagehide', onPageHide)
      if (playerRef.current) {
        playerRef.current.dispose()
        playerRef.current = null
      }
      repsRef.current = []
      setReady(false)
      setQualities([])
      setSelectedQuality(0)
    }
  }, [src, type, poster, onEnded, videoId, startTime])

  // ── Fullscreen tracking ─────────────────────────────────────────────────
  useEffect(() => {
    const onFsChange = () => {
      const isFs = document.fullscreenElement === wrapperRef.current
      setFullscreen(isFs)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const orientation = screen.orientation as any
      if (isFs) {
        // Auto-rotate the phone to landscape for fullscreen video. Best-effort:
        // rejects on desktop / iOS, which we ignore.
        orientation?.lock?.('landscape').catch(() => {})
      } else {
        orientation?.unlock?.()
        setFill(false) // back to letterboxed default for the next session
      }
    }
    document.addEventListener('fullscreenchange', onFsChange)
    return () => document.removeEventListener('fullscreenchange', onFsChange)
  }, [])

  // Detect a touch/coarse pointer so the tap-to-toggle-controls model kicks in.
  useEffect(() => {
    setCoarse(window.matchMedia?.('(pointer: coarse)').matches ?? false)
  }, [])

  // Apply the pinch-zoom fit imperatively — inline style beats the video.js CDN
  // stylesheet, which a className-based object-fit would lose to (leaving the
  // video stretched/filled even when we asked for contain).
  useEffect(() => {
    if (videoElRef.current) videoElRef.current.style.objectFit = fill ? 'cover' : 'contain'
  }, [fill, ready])

  // ── Controls auto-hide ──────────────────────────────────────────────────
  const showControls = useCallback(() => {
    setControlsVisible(true)
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current)
    hideTimerRef.current = setTimeout(() => {
      if (playerRef.current && !playerRef.current.paused() && !settingsOpen) {
        setControlsVisible(false)
      }
    }, 3000)
  }, [settingsOpen])

  const hideControls = useCallback(() => {
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current)
    setControlsVisible(false)
  }, [])

  useEffect(() => () => {
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current)
    if (singleTapTimerRef.current) clearTimeout(singleTapTimerRef.current)
  }, [])

  // ── Control actions ─────────────────────────────────────────────────────
  const togglePlay = useCallback(() => {
    const p = playerRef.current
    if (!p) return
    if (p.paused()) p.play()
    else p.pause()
  }, [])

  const toggleMute = useCallback(() => {
    const p = playerRef.current
    if (!p) return
    p.muted(!p.muted())
  }, [])

  const setPlayerVolume = useCallback((v: number) => {
    const p = playerRef.current
    if (!p) return
    const clamped = Math.min(1, Math.max(0, v))
    p.volume(clamped)
    p.muted(clamped === 0)
  }, [])

  const seekTo = useCallback((seconds: number) => {
    const p = playerRef.current
    if (!p) return
    const dur = p.duration() ?? 0
    p.currentTime(Math.min(dur || seconds, Math.max(0, seconds)))
  }, [])

  const toggleFullscreen = useCallback(() => {
    const el = wrapperRef.current
    if (!el) return
    if (document.fullscreenElement === el) {
      document.exitFullscreen()
      return
    }
    if (el.requestFullscreen) {
      el.requestFullscreen()
      return
    }
    // iOS Safari can't fullscreen a div — only the <video> via webkit API.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const video = containerRef.current?.querySelector('video') as any
    video?.webkitEnterFullscreen?.()
  }, [])

  // Tap on the video surface. On touch a tap just reveals (or dismisses) the
  // control bar — pausing/skipping/fullscreen are then the on-screen buttons.
  // With a mouse, a click toggles play as before.
  // Tap on the video surface (touch): a single tap reveals/dismisses the
  // controls; a double-tap on the left third skips back 10s and on the right
  // third skips forward 10s. A 300ms timer separates a lone tap from a double.
  // With a mouse, a click just toggles play.
  const onSurfaceClick = useCallback((e: React.MouseEvent) => {
    setSettingsOpen(false)
    if (!coarse) { togglePlay(); return }

    const rect = wrapperRef.current?.getBoundingClientRect()
    const width = rect?.width ?? 0
    const x = rect ? e.clientX - rect.left : 0
    const now = Date.now()
    const last = lastTapRef.current

    if (last && now - last.t < 300) {
      if (singleTapTimerRef.current) clearTimeout(singleTapTimerRef.current)
      lastTapRef.current = null
      const cur = playerRef.current?.currentTime() ?? 0
      if (x < width / 3) seekTo(cur - 10)        // double-tap left → back 10s
      else if (x > (width * 2) / 3) seekTo(cur + 10) // double-tap right → fwd 10s
      else { if (controlsVisible) hideControls(); else showControls() }
      showControls()
      return
    }

    lastTapRef.current = { t: now, x }
    if (singleTapTimerRef.current) clearTimeout(singleTapTimerRef.current)
    singleTapTimerRef.current = setTimeout(() => {
      lastTapRef.current = null
      if (controlsVisible) hideControls()
      else showControls()
    }, 300)
  }, [coarse, controlsVisible, hideControls, showControls, seekTo, togglePlay])

  // ── Pinch to zoom (fullscreen, touch) ───────────────────────────────────
  // Pinch out → fill the screen (cover); pinch in → letterboxed default
  // (contain). Only active in fullscreen so it never fights page scroll.
  const pinchDist = (t: React.TouchList): number =>
    Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY)

  const onTouchStart = useCallback((e: React.TouchEvent) => {
    if (e.touches.length === 2 && fullscreen) {
      pinchStartRef.current = pinchDist(e.touches)
    }
  }, [fullscreen])

  const onTouchMove = useCallback((e: React.TouchEvent) => {
    if (e.touches.length !== 2 || pinchStartRef.current === null) return
    e.preventDefault()
    const ratio = pinchDist(e.touches) / pinchStartRef.current
    if (ratio > 1.2) setFill(true)        // spread fingers → zoom to fill
    else if (ratio < 0.85) setFill(false) // pinch together → back to ratio
  }, [])

  const onTouchEnd = useCallback((e: React.TouchEvent) => {
    if (e.touches.length < 2) pinchStartRef.current = null
  }, [])

  const chooseQuality = useCallback((height: number) => {
    const reps = repsRef.current
    if (reps.length) reps.forEach(r => r.enabled(height === 0 ? true : r.height === height))
    setSelectedQuality(height)
  }, [])

  const chooseRate = useCallback((r: number) => {
    playerRef.current?.playbackRate(r)
    setRate(r)
  }, [])

  // Move to the adjacent preset playback rate (dir -1 slower, +1 faster),
  // clamped at the ends of PLAYBACK_RATES. Backs the < / > shortcuts.
  const stepRate = useCallback((dir: number) => {
    const p = playerRef.current
    if (!p) return
    const cur = p.playbackRate() ?? 1
    let idx = PLAYBACK_RATES.indexOf(cur)
    if (idx === -1) idx = PLAYBACK_RATES.indexOf(1)
    const next = PLAYBACK_RATES[Math.min(PLAYBACK_RATES.length - 1, Math.max(0, idx + dir))]
    p.playbackRate(next)
    setRate(next)
  }, [])

  // ── Scrubbing on the progress bar ───────────────────────────────────────
  const fracFromEvent = useCallback((clientX: number) => {
    const rect = barRef.current?.getBoundingClientRect()
    if (!rect || rect.width === 0) return 0
    return Math.min(1, Math.max(0, (clientX - rect.left) / rect.width))
  }, [])

  const onBarPointerDown = useCallback((e: React.PointerEvent) => {
    e.stopPropagation()
    const dur = playerRef.current?.duration() ?? 0
    if (!dur) return
    setScrubbing(true)
    seekTo(fracFromEvent(e.clientX) * dur)

    const onMove = (ev: PointerEvent) => {
      const f = fracFromEvent(ev.clientX)
      setHoverFrac(f)
      seekTo(f * dur)
    }
    const onUp = () => {
      setScrubbing(false)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }, [fracFromEvent, seekTo])

  // ── Keyboard shortcuts ──────────────────────────────────────────────────
  const onKeyDown = useCallback((e: React.KeyboardEvent) => {
    const p = playerRef.current
    if (!p) return
    switch (e.key) {
      case ' ':
      case 'k': e.preventDefault(); togglePlay(); break
      case 'ArrowLeft': e.preventDefault(); seekTo((p.currentTime() ?? 0) - 5); break
      case 'ArrowRight': e.preventDefault(); seekTo((p.currentTime() ?? 0) + 5); break
      case 'j': e.preventDefault(); seekTo((p.currentTime() ?? 0) - 10); break
      case 'l': e.preventDefault(); seekTo((p.currentTime() ?? 0) + 10); break
      case 'ArrowUp': e.preventDefault(); setPlayerVolume((p.volume() ?? 0) + 0.1); break
      case 'ArrowDown': e.preventDefault(); setPlayerVolume((p.volume() ?? 0) - 0.1); break
      case 'm': e.preventDefault(); toggleMute(); break
      case 'f': e.preventDefault(); toggleFullscreen(); break
      // < / > step through the preset playback rates (Shift+, / Shift+.).
      case '<': e.preventDefault(); stepRate(-1); break
      case '>': e.preventDefault(); stepRate(1); break
      // Frame-step while paused: nudge by a single ~30fps frame.
      case ',': if (p.paused()) { e.preventDefault(); seekTo((p.currentTime() ?? 0) - 1 / 30) } break
      case '.': if (p.paused()) { e.preventDefault(); seekTo((p.currentTime() ?? 0) + 1 / 30) } break
      default:
        // 0–9 jump to that tenth of the video (7 → 70%), matching YouTube.
        if (e.key >= '0' && e.key <= '9') {
          e.preventDefault()
          seekTo((p.duration() ?? 0) * (Number(e.key) / 10))
        }
    }
    showControls()
  }, [togglePlay, seekTo, setPlayerVolume, toggleMute, toggleFullscreen, stepRate, showControls])

  const playedFrac = duration > 0 ? (scrubbing && hoverFrac !== null ? hoverFrac : current / duration) : 0
  const bufferedFrac = duration > 0 ? Math.min(1, buffered / duration) : 0
  const VolumeIcon = muted || volume === 0 ? VolumeX : volume < 0.5 ? Volume1 : Volume2

  return (
    <div
      ref={wrapperRef}
      tabIndex={0}
      onMouseMove={showControls}
      onMouseLeave={() => { if (playerRef.current && !playerRef.current.paused() && !settingsOpen) setControlsVisible(false) }}
      onKeyDown={onKeyDown}
      className={cn(
        'group relative w-full aspect-video bg-black overflow-hidden select-none outline-none',
        fullscreen ? 'rounded-none' : 'rounded-xl',
        !controlsVisible && playing && 'cursor-none',
        className,
      )}
    >
      {/* Video.js mount point. The video's object-fit (contain vs cover) is set
          imperatively from the `fill` pinch-zoom state — see the effect above. */}
      <div
        ref={containerRef}
        className="absolute inset-0 [&_.video-js]:w-full [&_.video-js]:h-full [&_video]:w-full [&_video]:h-full"
      />

      {/* Transparent tap-capture layer. It sits ABOVE the <video> so a tap can't
          be swallowed by the native video element (which is why the surface was
          untappable on phones while playing). Center button (z-20) and control
          bar (z-30) sit above it, so their own taps still land. */}
      <div
        className={cn('absolute inset-0 z-10', fullscreen && 'touch-none')}
        onClick={onSurfaceClick}
        onDoubleClick={() => { if (!coarse) toggleFullscreen() }}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
      />

      {/* Center play/pause button — always shown when paused, and on touch
          whenever the controls are up so there's a large tap target to pause. */}
      {ready && (!playing || (coarse && controlsVisible)) && (
        <button
          onClick={e => { e.stopPropagation(); togglePlay() }}
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-20 flex items-center justify-center w-16 h-16 rounded-full bg-black/60 hover:bg-black/75 transition-colors"
          aria-label={playing ? 'Pause' : 'Play'}
        >
          {playing
            ? <Pause size={30} className="text-white" fill="currentColor" />
            : <Play size={30} className="text-white translate-x-0.5" fill="currentColor" />}
        </button>
      )}

      {/* Controls layer */}
      <div
        className={cn(
          'absolute inset-x-0 bottom-0 z-30 transition-opacity duration-200',
          controlsVisible || !playing ? 'opacity-100' : 'opacity-0 pointer-events-none',
        )}
        onClick={e => e.stopPropagation()}
        onDoubleClick={e => e.stopPropagation()}
      >
        {/* Bottom gradient for legibility */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/70 to-transparent" />

        <div className="relative px-3 pb-2">
          {/* Progress bar */}
          <div
            ref={barRef}
            onPointerDown={onBarPointerDown}
            onMouseMove={e => { e.stopPropagation(); setHoverFrac(fracFromEvent(e.clientX)) }}
            onMouseLeave={() => { if (!scrubbing) setHoverFrac(null) }}
            className="group/bar relative h-4 flex items-center cursor-pointer"
          >
            {/* Track */}
            <div className="relative w-full h-[3px] group-hover/bar:h-[5px] transition-[height] bg-white/30 rounded-full">
              {/* Buffered */}
              <div className="absolute inset-y-0 left-0 bg-white/40 rounded-full" style={{ width: `${bufferedFrac * 100}%` }} />
              {/* Hover preview */}
              {hoverFrac !== null && (
                <div className="absolute inset-y-0 left-0 bg-white/30 rounded-full" style={{ width: `${hoverFrac * 100}%` }} />
              )}
              {/* Played */}
              <div className="absolute inset-y-0 left-0 bg-yt-accent rounded-full" style={{ width: `${playedFrac * 100}%` }} />
              {/* Scrubber handle */}
              <div
                className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-yt-accent opacity-0 group-hover/bar:opacity-100 transition-opacity"
                style={{ left: `${playedFrac * 100}%` }}
              />
            </div>

            {/* Hover time tooltip */}
            {hoverFrac !== null && duration > 0 && (
              <div
                className="pointer-events-none absolute -top-7 -translate-x-1/2 px-1.5 py-0.5 rounded bg-black/80 text-white text-[11px] font-medium tabular-nums"
                style={{ left: `${hoverFrac * 100}%` }}
              >
                {formatTime(hoverFrac * duration)}
              </div>
            )}
          </div>

          {/* Button row */}
          <div className="flex items-center gap-1 text-white">
            {/* Play / pause */}
            <ControlButton onClick={togglePlay} label={playing ? 'Pause' : 'Play'}>
              {playing ? <Pause size={22} fill="currentColor" /> : <Play size={22} fill="currentColor" />}
            </ControlButton>

            {/* Volume */}
            <div className="group/vol flex items-center">
              <ControlButton onClick={toggleMute} label={muted ? 'Unmute' : 'Mute'}>
                <VolumeIcon size={22} />
              </ControlButton>
              <div className="flex items-center overflow-hidden w-0 group-hover/vol:w-20 transition-[width] duration-200">
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={muted ? 0 : volume}
                  onChange={e => setPlayerVolume(parseFloat(e.target.value))}
                  aria-label="Volume"
                  className="yt-volume mx-2 w-16 h-1 cursor-pointer appearance-none rounded-full bg-white/40"
                  style={{ background: `linear-gradient(to right, #fff ${(muted ? 0 : volume) * 100}%, rgba(255,255,255,0.4) ${(muted ? 0 : volume) * 100}%)` }}
                />
              </div>
            </div>

            {/* Time */}
            <span className="ml-1 text-[13px] font-medium tabular-nums text-white/90">
              {formatTime(current)} <span className="text-white/60">/ {formatTime(duration)}</span>
            </span>

            <div className="flex-1" />

            {/* Settings (quality + speed) */}
            <div className="relative">
              <ControlButton
                onClick={() => { setSettingsView('main'); setSettingsOpen(o => !o) }}
                label="Settings"
              >
                <Settings size={22} className={cn('transition-transform', settingsOpen && 'rotate-45')} />
              </ControlButton>

              {settingsOpen && (
                <div className="absolute bottom-12 right-0 min-w-[220px] rounded-xl bg-black/90 backdrop-blur text-white text-sm py-1 shadow-2xl overflow-hidden">
                  {settingsView === 'main' && (
                    <>
                      <SettingsRow
                        onClick={() => setSettingsView('speed')}
                        label="Playback speed"
                        value={rate === 1 ? 'Normal' : `${rate}×`}
                      />
                      <SettingsRow
                        onClick={() => setSettingsView('quality')}
                        label="Quality"
                        value={selectedQuality === 0 ? 'Auto' : `${selectedQuality}p`}
                        disabled={qualities.length === 0}
                      />
                    </>
                  )}

                  {settingsView === 'speed' && (
                    <>
                      <SubmenuHeader onBack={() => setSettingsView('main')} title="Playback speed" />
                      {PLAYBACK_RATES.map(r => (
                        <OptionRow
                          key={r}
                          label={r === 1 ? 'Normal' : `${r}×`}
                          active={rate === r}
                          onClick={() => { chooseRate(r); setSettingsView('main') }}
                        />
                      ))}
                    </>
                  )}

                  {settingsView === 'quality' && (
                    <>
                      <SubmenuHeader onBack={() => setSettingsView('main')} title="Quality" />
                      <OptionRow
                        label="Auto"
                        active={selectedQuality === 0}
                        onClick={() => { chooseQuality(0); setSettingsView('main') }}
                      />
                      {qualities.map(q => (
                        <OptionRow
                          key={q.height}
                          label={q.label}
                          active={selectedQuality === q.height}
                          onClick={() => { chooseQuality(q.height); setSettingsView('main') }}
                        />
                      ))}
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Fullscreen */}
            <ControlButton onClick={toggleFullscreen} label={fullscreen ? 'Exit full screen' : 'Full screen'}>
              {fullscreen ? <Minimize size={22} /> : <Maximize size={22} />}
            </ControlButton>
          </div>
        </div>
      </div>
    </div>
  )
}

function ControlButton({ children, onClick, label }: { children: React.ReactNode; onClick: () => void; label: string }) {
  return (
    <button
      onClick={e => { e.stopPropagation(); onClick() }}
      aria-label={label}
      className="flex items-center justify-center w-10 h-10 rounded-full hover:bg-white/10 transition-colors"
    >
      {children}
    </button>
  )
}

function SettingsRow({ label, value, onClick, disabled }: { label: string; value: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className="flex w-full items-center justify-between gap-6 px-4 py-2.5 text-left hover:bg-white/10 disabled:opacity-40 disabled:hover:bg-transparent"
    >
      <span>{label}</span>
      <span className="flex items-center gap-1 text-white/70">
        {value}
        <ChevronRight size={16} />
      </span>
    </button>
  )
}

function SubmenuHeader({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <button
      onClick={onBack}
      className="flex w-full items-center gap-2 px-3 py-2.5 text-left border-b border-white/10 hover:bg-white/10 font-medium"
    >
      <ChevronLeft size={18} />
      {title}
    </button>
  )
}

function OptionRow({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-white/10"
    >
      <Check size={16} className={cn(active ? 'opacity-100' : 'opacity-0')} />
      <span>{label}</span>
    </button>
  )
}
