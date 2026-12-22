/**
 * Piped → canonical-shape adapter.
 *
 * The app consumes a single canonical set of video API shapes (see lib/types.ts).
 * This module talks to a self-hosted Piped backend (NewPipeExtractor) and maps
 * every response into those canonical shapes the rest of the app understands.
 * server-api.ts calls these mappers; nothing downstream needs to know the source.
 *
 * Server-side only — it reaches piped-backend over the Docker `homelab` network.
 *
 * Piped wins that this layer exposes natively (vs the old yt-dlp experiment):
 *  - every card carries an uploader avatar, duration, views, date and a real
 *    `isShort` flag — no oEmbed/corpus hydration, no 60s Shorts heuristic;
 *  - /streams hands over DASH init/index byte ranges directly (no mp4 probing);
 *  - relatedStreams is YouTube's real related-video graph;
 *  - comments + channel/search/playlist pages paginate via one opaque `nextpage`.
 */
import type {
  Video,
  VideoDetail,
  VideoStream,
  VideoThumbnail,
  Channel,
  ChannelPlaylist,
  PlaylistDetail,
  SearchResult,
  Comment,
} from './types'

const DEFAULT_PIPED_URL = 'http://piped-backend:8080'

/**
 * Base URL of the Piped backend. Env-overridable for now; this will move to the
 * app_config table (the `piped_url` key) when the instance-settings screen is
 * wired up, so a deployment can target any self-hosted instance.
 */
export function getPipedUrl(): string {
  return (process.env.PIPED_API_URL ?? DEFAULT_PIPED_URL).replace(/\/+$/, '')
}

// Upstream Piped extraction can occasionally hang indefinitely on certain
// resources (notably some channel playlists), and fetch() has no built-in
// timeout — so a single stuck request would hang an entire server render
// forever (a channel page never responds). Abort after this many ms so the
// request throws instead, letting the catch-guarded callers degrade gracefully.
const PIPED_TIMEOUT_MS = 12_000

export async function pipedFetch<T>(
  path: string,
  params?: Record<string, string>,
  revalidate = 300,
  timeoutMs = PIPED_TIMEOUT_MS,
  // Optional per-instance base URL (lets a PipedProvider target a specific
  // instance). Defaults to the configured/env instance.
  baseUrl?: string,
): Promise<T> {
  const base = (baseUrl && baseUrl.length ? baseUrl : getPipedUrl()).replace(/\/+$/, '')
  const url = new URL(`${base}/${path.replace(/^\/+/, '')}`)
  if (params) Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v))
  const res = await fetch(url.toString(), {
    next: { revalidate },
    signal: AbortSignal.timeout(timeoutMs),
  })
  if (!res.ok) throw new Error(`Piped ${path} → ${res.status}`)
  return res.json()
}

// ── Raw Piped response shapes (subset used) ──────────────────────────────────

/** A stream/channel/playlist card, shared across search/trending/related/etc. */
interface PipedItem {
  url?: string
  type?: 'stream' | 'channel' | 'playlist'
  title?: string
  name?: string
  thumbnail?: string
  uploaderName?: string
  uploaderUrl?: string
  uploaderAvatar?: string
  uploadedDate?: string | null
  uploaded?: number
  duration?: number
  views?: number
  uploaderVerified?: boolean
  verified?: boolean
  isShort?: boolean
  shortDescription?: string
  // channel-card extras
  description?: string
  subscribers?: number
  videos?: number
}

interface PipedStreamFormat {
  url?: string
  format?: string
  quality?: string
  mimeType?: string
  codec?: string | null
  audioTrackId?: string | null
  audioTrackName?: string | null
  videoOnly?: boolean
  itag?: number
  bitrate?: number
  initStart?: number
  initEnd?: number
  indexStart?: number
  indexEnd?: number
  width?: number
  height?: number
  fps?: number
  contentLength?: number
  audioTrackLocale?: string | null
}

interface PipedStreams {
  title?: string
  description?: string
  uploadDate?: string
  uploader?: string
  uploaderUrl?: string
  uploaderAvatar?: string
  thumbnailUrl?: string
  hls?: string | null
  dash?: string | null
  category?: string
  uploaderVerified?: boolean
  duration?: number
  views?: number
  likes?: number
  dislikes?: number
  uploaderSubscriberCount?: number
  uploaded?: number
  audioStreams?: PipedStreamFormat[]
  videoStreams?: PipedStreamFormat[]
  relatedStreams?: PipedItem[]
  livestream?: boolean
  proxyUrl?: string
}

interface PipedComment {
  author?: string
  thumbnail?: string
  commentId?: string
  commentText?: string
  commentedTime?: string
  commentorUrl?: string
  repliesPage?: string | null
  likeCount?: number
  replyCount?: number
  hearted?: boolean
  pinned?: boolean
  verified?: boolean
  creatorReplied?: boolean
  channelOwner?: boolean
}

interface PipedComments {
  comments?: PipedComment[]
  nextpage?: string | null
  disabled?: boolean
  commentCount?: number
}

interface PipedSearch {
  items?: PipedItem[]
  nextpage?: string | null
  suggestion?: string | null
  corrected?: boolean
}

interface PipedChannel {
  id?: string
  name?: string
  avatarUrl?: string
  bannerUrl?: string
  description?: string
  nextpage?: string | null
  subscriberCount?: number
  verified?: boolean
  relatedStreams?: PipedItem[]
  tabs?: { name?: string; data?: string }[]
}

interface PipedPlaylist {
  name?: string
  thumbnailUrl?: string
  description?: string | null
  bannerUrl?: string | null
  nextpage?: string | null
  uploader?: string
  uploaderUrl?: string
  uploaderAvatar?: string
  videos?: number
  relatedStreams?: PipedItem[]
}

// ── Mapped output types ──────────────────────────────────────────────────────

/** Card carrying Piped's real `isShort` so the Shorts filter can trust it
 * instead of the 60s length heuristic. */
export type MappedVideo = Video & { isShort?: boolean }

/** A page of items plus Piped's opaque continuation token (null when no more). */
export interface Page<T> {
  items: T[]
  nextpage: string | null
}

// ── Parse helpers ────────────────────────────────────────────────────────────

/** Extract the 11-char video id from a Piped `/watch?v=ID` url (or a bare id). */
export function parseVideoId(url?: string): string {
  if (!url) return ''
  const m = url.match(/[?&]v=([\w-]{11})/) ?? url.match(/^([\w-]{11})$/)
  return m ? m[1] : ''
}

/** Extract the channel id from a Piped `/channel/UC…` url. */
export function parseChannelId(url?: string): string {
  if (!url) return ''
  const m = url.match(/\/channel\/([\w-]+)/)
  return m ? m[1] : ''
}

/** Extract the playlist id from a Piped `/playlist?list=ID` url. */
export function parsePlaylistId(url?: string): string {
  if (!url) return ''
  const m = url.match(/[?&]list=([\w-]+)/)
  return m ? m[1] : ''
}

/** Single-entry thumbnail list. Width is set high so getBestThumbnail (which
 * picks the first entry at/above a min width) always selects it. */
function thumbList(url?: string, width = 1280, height = 720): VideoThumbnail[] {
  if (!url) return []
  return [{ quality: 'maxres', url, width, height }]
}

function avatarList(url?: string, size = 176): { url: string; width: number; height: number }[] {
  if (!url) return []
  return [{ url, width: size, height: size }]
}

/** Piped marks livestreams with duration -1 (cards) or the livestream flag. */
function isLive(duration?: number): boolean {
  return (duration ?? 0) < 0
}

// ── Card / list mapping ──────────────────────────────────────────────────────

/** Piped stream card → Invidious Video (+ isShort). */
export function mapVideoCard(item: PipedItem): MappedVideo {
  const live = isLive(item.duration)
  return {
    videoId: parseVideoId(item.url),
    title: item.title ?? '',
    author: item.uploaderName ?? '',
    authorId: parseChannelId(item.uploaderUrl),
    authorUrl: item.uploaderUrl ?? '',
    authorThumbnails: item.uploaderAvatar ? thumbList(item.uploaderAvatar, 176, 176) : undefined,
    videoThumbnails: thumbList(item.thumbnail),
    description: item.shortDescription ?? '',
    descriptionHtml: item.shortDescription ?? '',
    lengthSeconds: live ? 0 : item.duration ?? 0,
    viewCount: item.views ?? 0,
    published: item.uploaded ? Math.floor(item.uploaded / 1000) : 0,
    publishedText: item.uploadedDate ?? '',
    isUpcoming: false,
    liveNow: live,
    isShort: item.isShort ?? false,
  }
}

/** Map a flat list of Piped cards (trending/related/uploads/playlist items),
 * dropping any without a resolvable video id. */
export function mapVideoCards(items?: PipedItem[]): MappedVideo[] {
  return (items ?? []).filter(i => (i.type ?? 'stream') === 'stream').map(mapVideoCard).filter(v => v.videoId)
}

/** Map trending/search cards for the Explore feed, upgrading each card's
 * low-res thumbnail (Piped serves sd/hqdefault here) to a sharp unsigned
 * maxresdefault — the proxy falls back to hqdefault when a video has no maxres —
 * so Explore cards match the home grid's quality. */
export function mapExploreCards(items?: PipedItem[]): MappedVideo[] {
  return mapVideoCards(items).map(v => ({
    ...v,
    videoThumbnails: unsignedMaxresThumb(v.videoThumbnails, v.videoId),
  }))
}

// ── Stream / watch-page mapping ──────────────────────────────────────────────

/** Build an Invidious VideoStream from a Piped video/audio format, carrying the
 * DASH byte ranges Piped provides directly (no probing). */
function mapStreamFormat(f: PipedStreamFormat, isAudio: boolean): VideoStream {
  const mime = f.mimeType ?? (isAudio ? 'audio/mp4' : 'video/mp4')
  const type = f.codec ? `${mime}; codecs="${f.codec}"` : mime
  const range = (a?: number, b?: number) => (a != null && b != null ? `${a}-${b}` : undefined)
  const stream: VideoStream = {
    url: f.url ?? '',
    itag: f.itag ?? 0,
    type,
    quality: f.quality ?? '',
    qualityLabel: f.quality ?? '',
    bitrate: f.bitrate ?? 0,
    init: range(f.initStart, f.initEnd),
    index: range(f.indexStart, f.indexEnd),
    clen: f.contentLength != null ? String(f.contentLength) : undefined,
    container: f.format ? f.format.toLowerCase() : undefined,
    encoding: f.codec ?? undefined,
  }
  if (isAudio) {
    if (f.audioTrackId || f.audioTrackName) {
      stream.audioTrack = {
        id: f.audioTrackId ?? '',
        displayName: f.audioTrackName ?? '',
        audioIsDefault: false,
      }
    }
  } else if (f.width && f.height) {
    stream.size = `${f.width}x${f.height}`
    stream.resolution = `${f.height}p`
    if (f.fps) stream.fps = f.fps
  }
  return stream
}

/**
 * Piped /streams/{id} → Invidious VideoDetail.
 *
 * Invidious splits streams into `formatStreams` (progressive, muxed audio+video)
 * and `adaptiveFormats` (DASH: video-only + audio-only). Piped's videoStreams
 * flags muxed entries with videoOnly=false, so:
 *   formatStreams   = videoStreams where !videoOnly
 *   adaptiveFormats = videoStreams where videoOnly  +  all audioStreams
 * The DASH builder reads init/index/clen off adaptiveFormats, which Piped fills.
 */
export function mapStreamDetail(videoId: string, s: PipedStreams): VideoDetail {
  const videoStreams = s.videoStreams ?? []
  const progressive = videoStreams.filter(f => !f.videoOnly).map(f => mapStreamFormat(f, false))
  const adaptive = [
    ...videoStreams.filter(f => f.videoOnly).map(f => mapStreamFormat(f, false)),
    ...(s.audioStreams ?? []).map(f => mapStreamFormat(f, true)),
  ]
  return {
    videoId,
    title: s.title ?? '',
    author: s.uploader ?? '',
    authorId: parseChannelId(s.uploaderUrl),
    authorUrl: s.uploaderUrl ?? '',
    authorThumbnails: avatarList(s.uploaderAvatar) as VideoThumbnail[],
    videoThumbnails: thumbList(s.thumbnailUrl),
    description: s.description ?? '',
    descriptionHtml: s.description ?? '',
    lengthSeconds: s.duration ?? 0,
    viewCount: s.views ?? 0,
    published: s.uploaded ? Math.floor(s.uploaded / 1000) : 0,
    publishedText: s.uploadDate ?? '',
    isUpcoming: false,
    liveNow: Boolean(s.livestream),
    adaptiveFormats: adaptive,
    formatStreams: progressive,
    recommendedVideos: mapVideoCards(s.relatedStreams),
    subCountText: s.uploaderSubscriberCount != null ? formatCount(s.uploaderSubscriberCount) : '',
    likeCount: s.likes ?? 0,
    allowRatings: true,
    rating: 0,
    hlsUrl: s.hls ?? undefined,
  }
}

// ── Comments ─────────────────────────────────────────────────────────────────

function mapComment(c: PipedComment): Comment {
  return {
    author: c.author ?? '',
    authorThumbnails: c.thumbnail ? [{ url: c.thumbnail }] : [],
    authorId: parseChannelId(c.commentorUrl),
    content: c.commentText ?? '',
    contentHtml: c.commentText ?? '',
    // Piped only gives a relative time string, no unix timestamp.
    published: 0,
    publishedText: c.commentedTime ?? '',
    likeCount: c.likeCount ?? 0,
    isEdited: false,
    isPinned: Boolean(c.pinned),
    isVerified: Boolean(c.verified),
    isOwner: Boolean(c.channelOwner),
    creatorHearted: Boolean(c.hearted),
    creatorReplied: Boolean(c.creatorReplied),
    replyCount: c.replyCount ?? 0,
    repliesToken: c.repliesPage ?? null,
  }
}

export function mapComments(data: PipedComments): {
  comments: Comment[]
  commentCount: number | null
  nextpage: string | null
  disabled: boolean
} {
  return {
    comments: (data.comments ?? []).map(mapComment),
    commentCount: data.commentCount ?? null,
    nextpage: data.nextpage ?? null,
    disabled: Boolean(data.disabled),
  }
}

// ── Search ───────────────────────────────────────────────────────────────────

/** One Piped search/suggestion item → an Invidious SearchResult row, or null
 * for unknown row types. */
function mapSearchItem(item: PipedItem): SearchResult | null {
  const type = item.type ?? 'stream'
  if (type === 'stream') {
    return {
      type: 'video',
      videoId: parseVideoId(item.url),
      title: item.title ?? '',
      author: item.uploaderName ?? '',
      authorId: parseChannelId(item.uploaderUrl),
      videoThumbnails: thumbList(item.thumbnail),
      lengthSeconds: isLive(item.duration) ? 0 : item.duration ?? 0,
      viewCount: item.views ?? 0,
      publishedText: item.uploadedDate ?? '',
    }
  }
  if (type === 'channel') {
    return {
      type: 'channel',
      authorId: parseChannelId(item.url),
      author: item.name ?? '',
      title: item.name ?? '',
      videoThumbnails: thumbList(item.thumbnail, 176, 176),
    }
  }
  if (type === 'playlist') {
    return {
      type: 'playlist',
      playlistId: parsePlaylistId(item.url),
      title: item.name ?? '',
      author: item.uploaderName ?? '',
      playlistThumbnail: item.thumbnail ?? '',
      videoCount: item.videos ?? 0,
    }
  }
  return null
}

export function mapSearch(data: PipedSearch): Page<SearchResult> {
  return {
    items: (data.items ?? []).map(mapSearchItem).filter((r): r is SearchResult => r !== null),
    nextpage: data.nextpage ?? null,
  }
}

// ── Channel ──────────────────────────────────────────────────────────────────

export function mapChannel(c: PipedChannel): Channel {
  return {
    authorId: c.id ?? '',
    author: c.name ?? '',
    authorUrl: c.id ? `/channel/${c.id}` : '',
    authorThumbnails: avatarList(c.avatarUrl),
    authorBanners: c.bannerUrl ? [{ url: c.bannerUrl, width: 0, height: 0 }] : undefined,
    authorVerified: Boolean(c.verified),
    description: c.description ?? '',
    descriptionHtml: c.description ?? '',
    subCount: c.subscriberCount ?? 0,
    totalViews: 0,
    joined: 0,
    autoGenerated: false,
    isFamilyFriendly: true,
    tags: [],
    tabs: (c.tabs ?? []).map(t => t.name ?? '').filter(Boolean),
  }
}

/** Rebuild an *unsigned* maxresdefault thumbnail URL from a video id, reusing the
 * proxy origin of the card's existing thumbnail. Piped's channel cards only carry
 * an hqdefault (480×360) URL signed for that exact path, so the signature can't be
 * reused for a higher-res path; the proxy, however, serves unsigned thumbnails
 * (`/vi/<id>/maxresdefault.jpg?host=i.ytimg.com`) directly. The image route falls
 * back to hqdefault for the minority of videos that have no maxres. */
function unsignedMaxresThumb(thumbs: VideoThumbnail[], videoId: string): VideoThumbnail[] {
  if (!videoId || !thumbs.length) return thumbs
  let origin: string
  try {
    origin = new URL(thumbs[0].url).origin
  } catch {
    return thumbs
  }
  const url = `${origin}/vi/${videoId}/maxresdefault.jpg?host=i.ytimg.com`
  return [{ quality: 'maxres', url, width: 1280, height: 720 }]
}

/** A channel's uploads page lives in relatedStreams; pair it with the
 * continuation token for "load more".
 *
 * Piped's channel cards are degraded versions of what `/streams` returns for the
 * same video: `uploaderAvatar` is null and the thumbnail is a low-res hqdefault.
 * Since every card here belongs to this one channel, backfill the missing avatar
 * from the channel's top-level `avatarUrl`, and swap in a sharp unsigned maxres
 * thumbnail. Without this, subscription-sourced home-feed cards show initials +
 * a blurry thumbnail while recommendation cards (from `/streams`) look sharp. */
export function mapChannelUploads(c: PipedChannel): Page<MappedVideo> {
  const avatar = thumbList(c.avatarUrl, 176, 176)
  const items = mapVideoCards(c.relatedStreams).map(v => ({
    ...v,
    authorThumbnails: v.authorThumbnails ?? (avatar.length ? avatar : undefined),
    videoThumbnails: unsignedMaxresThumb(v.videoThumbnails, v.videoId),
  }))
  return { items, nextpage: c.nextpage ?? null }
}

// ── Playlists ────────────────────────────────────────────────────────────────

export function mapPlaylistDetail(playlistId: string, p: PipedPlaylist): PlaylistDetail {
  return {
    title: p.name ?? '',
    playlistId,
    author: p.uploader ?? '',
    authorId: parseChannelId(p.uploaderUrl),
    description: p.description ?? undefined,
    videoCount: p.videos ?? (p.relatedStreams?.length ?? 0),
    videos: mapVideoCards(p.relatedStreams),
  }
}

/** Page of playlist items with the continuation token, for paginated playlists. */
export function mapPlaylistPage(p: PipedPlaylist): Page<MappedVideo> {
  return { items: mapVideoCards(p.relatedStreams), nextpage: p.nextpage ?? null }
}

/** A Piped playlist card (channel Playlists tab) → Invidious ChannelPlaylist. */
export function mapChannelPlaylist(item: PipedItem): ChannelPlaylist {
  return {
    title: item.name ?? '',
    playlistId: parsePlaylistId(item.url),
    playlistThumbnail: item.thumbnail ?? '',
    videoCount: item.videos ?? 0,
  }
}

// ── misc ─────────────────────────────────────────────────────────────────────

/** Compact subscriber/view count text (e.g. 1234567 → "1.2M"), matching the
 * `subCountText` Invidious renders. */
function formatCount(n: number): string {
  if (n < 1000) return String(n)
  const units = [
    { v: 1e9, s: 'B' },
    { v: 1e6, s: 'M' },
    { v: 1e3, s: 'K' },
  ]
  for (const { v, s } of units) {
    if (n >= v) return `${(n / v).toFixed(1).replace(/\.0$/, '')}${s}`
  }
  return String(n)
}
