import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'
import type { VideoThumbnail } from './types'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatDuration(seconds: number): string {
  if (!seconds) return '0:00'
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = seconds % 60
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
  return `${m}:${String(s).padStart(2, '0')}`
}

export function formatViews(count: number): string {
  if (count >= 1_000_000_000) return `${(count / 1_000_000_000).toFixed(1)}B views`
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1)}M views`
  if (count >= 1_000) return `${(count / 1_000).toFixed(1)}K views`
  return `${count} views`
}

/**
 * Render an upload date as a human-readable absolute date ("15 Jun 2026").
 * Accepts a unix timestamp (seconds) or an ISO 8601 string; returns '' when
 * neither yields a valid date.
 */
export function formatPublished(value: number | string): string {
  const d = typeof value === 'number' ? new Date(value * 1000) : new Date(value)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}

export function formatViewsShort(count: number): string {
  if (count >= 1_000_000_000) return `${(count / 1_000_000_000).toFixed(1)}B`
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1)}M`
  if (count >= 1_000) return `${(count / 1_000).toFixed(0)}K`
  return String(count)
}

const PLACEHOLDER_THUMB = '/placeholder-thumb.jpg'

/**
 * Route any Piped image URL through our own proxy.
 *
 * Piped emits thumbnail URLs pointing at its in-network stream proxy
 * (`http://piped-proxy:8080/vi/<id>/hq720.jpg?host=i.ytimg.com&…`), unreachable
 * from the browser. We extract the path+query and serve it via
 * `/api/image`, which forwards to piped-proxy server-side.
 */
export function toImageProxy(url?: string): string {
  if (!url) return PLACEHOLDER_THUMB
  if (url.startsWith('/api/image')) return url

  // Capture everything after the authority (path + query string).
  const match = url.match(/^[a-z]+:\/\/[^/]*(\/.*)$/i)
  const path = match ? match[1] : url.startsWith('/') ? url : null
  if (!path) return PLACEHOLDER_THUMB

  return `/api/image?path=${encodeURIComponent(path)}`
}

export function getBestThumbnail(thumbnails: VideoThumbnail[], minWidth = 320): string {
  if (!thumbnails?.length) return PLACEHOLDER_THUMB
  const sorted = [...thumbnails].sort((a, b) => a.width - b.width)
  const best = sorted.find(t => t.width >= minWidth) ?? sorted[sorted.length - 1]
  return toImageProxy(best.url)
}

/**
 * Channel/author avatars come from YouTube's ggpht / googleusercontent CDNs.
 * Piped already rewrites them to its stream proxy
 * (`http://piped-proxy:8080/<id>?host=yt3.googleusercontent.com`), so we just
 * strip the authority and route the path+query through the same image proxy.
 * Returns '' when absent so callers fall back to initials.
 */
export function toAvatarProxy(url?: string): string {
  if (!url) return ''
  if (url.startsWith('/api/image')) return url
  const match = url.match(/^[a-z]+:\/\/[^/]*(\/.*)$/i)
  const path = match ? match[1] : url.startsWith('/') ? url : null
  if (!path) return ''
  return `/api/image?path=${encodeURIComponent(path)}`
}

export function getBestAvatar(thumbnails?: { url: string; width: number }[], minWidth = 76): string {
  if (!thumbnails?.length) return ''
  const sorted = [...thumbnails].sort((a, b) => a.width - b.width)
  const best = sorted.find(t => t.width >= minWidth) ?? sorted[sorted.length - 1]
  return toAvatarProxy(best.url)
}
