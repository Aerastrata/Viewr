import type { Video } from './types'

// Render-ready card the rec engine now returns alongside each recommended id, so
// grids can paint a full VideoCard without a per-video /streams round-trip.
export interface RecCard {
  videoId: string
  title: string
  author: string
  authorId: string
  lengthSeconds: number | null
  avatar: string
  publishedText: string
  views: number | null
  published: number | null
}

// Human "x ago" string from an epoch (seconds), matching how Piped labels
// cards. Derived on the client so both rec-card paths (ingest's "3 months ago"
// string and the backfill's ISO timestamp) render identically; both reliably
// carry the epoch, the strings don't.
const UNITS: [label: string, secs: number][] = [
  ['year', 31536000],
  ['month', 2592000],
  ['week', 604800],
  ['day', 86400],
  ['hour', 3600],
  ['minute', 60],
]
function relativeTime(published: number): string {
  if (!published) return ''
  const diff = Math.floor(Date.now() / 1000) - published
  if (diff < 60) return 'just now'
  for (const [label, secs] of UNITS) {
    const n = Math.floor(diff / secs)
    if (n >= 1) return `${n} ${label}${n > 1 ? 's' : ''} ago`
  }
  return 'just now'
}

// Reconstruct an *unsigned* maxres thumbnail path served by piped-proxy. The
// image route (/api/image) prepends the proxy origin server-side and falls back
// to hqdefault for the minority of videos without a maxres frame, so a bare
// video id is enough — no stored, expiring thumbnail URL needed.
function thumbPath(videoId: string): string {
  const path = `/vi/${videoId}/maxresdefault.jpg?host=i.ytimg.com`
  return `/api/image?path=${encodeURIComponent(path)}`
}

/**
 * Turn a rec-engine card into the Video shape VideoCard renders. The avatar URL
 * stays raw (VideoCard's getBestAvatar proxies it); the thumbnail is rebuilt from
 * the id so it never depends on a stored, expiring URL.
 */
export function cardToVideo(card: RecCard): Video {
  return {
    videoId: card.videoId,
    title: card.title ?? '',
    author: card.author ?? '',
    authorId: card.authorId ?? '',
    authorUrl: card.authorId ? `/channel/${card.authorId}` : '',
    authorThumbnails: card.avatar
      ? [{ quality: 'high', url: card.avatar, width: 176, height: 176 }]
      : undefined,
    videoThumbnails: [{ quality: 'maxres', url: thumbPath(card.videoId), width: 1280, height: 720 }],
    description: '',
    descriptionHtml: '',
    lengthSeconds: card.lengthSeconds ?? 0,
    viewCount: card.views ?? 0,
    published: card.published ?? 0,
    // Derive from the epoch so ingest- and backfill-sourced cards read alike
    // ("3 months ago"); fall back to any stored human string if the epoch is absent.
    publishedText: card.published ? relativeTime(card.published) : (card.publishedText ?? ''),
    isUpcoming: false,
    liveNow: false,
  }
}
