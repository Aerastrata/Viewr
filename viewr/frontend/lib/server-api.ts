/**
 * Server-side data fetching — calls the self-hosted Piped backend (via the
 * adapter in lib/piped.ts) and the rec backend directly over the Docker
 * network. Never used on the client.
 *
 * Piped paginates by opaque `nextpage` tokens, but several client components
 * (ChannelVideos, ChannelLive, CommentsSection) page numerically / by depth.
 * Rather than rewrite those, this module bridges the two: a small per-resource
 * cursor cache turns sequential page requests into token follows. Single-
 * household homelab scale, so a shared in-process cursor is fine.
 */
import type { Video, VideoDetail, VideoStream, Channel, ChannelPlaylist, PlaylistDetail, SearchResult, PlaybackSource, Comment } from './types'
import { cardToVideo, type RecCard } from './rec-card'
import { buildRouter } from './providers/router'
import type { ProviderConfig } from './providers/types'
import {
  pipedFetch,
  mapVideoCards,
  mapExploreCards,
  mapChannel,
  mapChannelUploads,
  mapChannelPlaylist,
  mapSearch,
  mapComments,
  type MappedVideo,
} from './piped'

const BACKEND = process.env.BACKEND_URL ?? 'http://backend:8000'

// Raw Piped response shapes are internal to lib/piped.ts; recover them from the
// exported mapper signatures so we can type pipedFetch calls without re-exports.
type InCards = Parameters<typeof mapVideoCards>[0]
type InChannel = Parameters<typeof mapChannelUploads>[0]
type InSearch = Parameters<typeof mapSearch>[0]
type InComments = Parameters<typeof mapComments>[0]
type InPlaylistItem = Parameters<typeof mapChannelPlaylist>[0]
type InTabs = { content?: InCards; nextpage?: string | null }

// ── Content filtering ───────────────────────────────────────────────────────
// Two persistent annoyances we strip out of every list-style feed:
//   1. YouTube Shorts — Piped flags these explicitly with NewPipe's
//      `isShortFormContent` (mapped to `isShort`), which is the authoritative
//      SHORTS signal YouTube itself uses. We trust that flag, with a portrait-
//      stream geometry check as a backstop for the few flagless endpoints that
//      still carry stream dimensions. The old "<= 60s" duration heuristic is
//      gone: it wrongly hid legitimate short landscape videos.
//   2. Non-English content — heuristically reject titles whose letters are
//      mostly non-Latin scripts (CJK, Cyrillic, Arabic, Hangul, Thai, …).
// Applied to every feed that returns a *list* of videos; getVideo() itself stays
// unfiltered so a directly-opened video still plays.

type FilterableVideo = {
  lengthSeconds?: number
  liveNow?: boolean
  title?: string
  isShort?: boolean
  adaptiveFormats?: VideoStream[]
  formatStreams?: VideoStream[]
}

// Trust Piped's explicit isShort flag first; otherwise fall back to detecting a
// portrait video stream (height > width), which only true Shorts have. No
// duration guessing — a short landscape clip is a normal video, not a Short.
function isShort(v: FilterableVideo): boolean {
  if (v.liveNow) return false
  if (v.isShort) return true
  const streams = [...(v.adaptiveFormats ?? []), ...(v.formatStreams ?? [])]
  for (const s of streams) {
    const m = s.size?.match(/^(\d+)x(\d+)$/)
    if (m) {
      const w = Number(m[1]), h = Number(m[2])
      if (w && h) return h > w // portrait video stream → Short
    }
  }
  return false
}

// Non-Latin script blocks: Greek, Cyrillic, Hebrew, Arabic, Devanagari, Thai,
// Hiragana/Katakana, CJK (incl. ext-A), Hangul, and CJK/fullwidth forms.
const NON_LATIN =
  /[\u0370-\u03FF\u0400-\u04FF\u0590-\u05FF\u0600-\u06FF\u0900-\u097F\u0E00-\u0E7F\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uAC00-\uD7AF\uFF00-\uFFEF]/g
// Latin letters incl. Latin-1 Supplement / Extended-A/B accents.
const LATIN = /[A-Za-z\u00C0-\u024F]/g

function isLikelyEnglish(title?: string): boolean {
  if (!title) return true
  const nonLatin = (title.match(NON_LATIN) ?? []).length
  if (!nonLatin) return true // pure Latin / numbers / emoji — keep
  const latin = (title.match(LATIN) ?? []).length
  return nonLatin / (nonLatin + latin) < 0.3
}

function keepVideo(v: FilterableVideo): boolean {
  return !isShort(v) && isLikelyEnglish(v.title)
}

function filterVideos<T extends FilterableVideo>(videos: T[]): T[] {
  return videos.filter(keepVideo)
}

/** Search returns mixed types — only filter the video rows; keep channels/playlists. */
function filterSearchResults(results: SearchResult[]): SearchResult[] {
  return results.filter(r => r.type !== 'video' || keepVideo(r))
}

/** A valid YouTube video id is 11 url-safe chars; reject undefined/stub ids. */
function isValidVideoId(id: unknown): id is string {
  return typeof id === 'string' && /^[\w-]{11}$/.test(id)
}

// ── Stream proxying ───────────────────────────────────────────────────────────
// Piped rewrites googlevideo URLs to its own in-network piped-proxy
// (http://piped-proxy:8080/videoplayback?...&host=...googlevideo.com), which the
// browser can't reach. Re-point them at our /api/videoplayback route, which
// forwards to piped-proxy server-side. The signed query (incl. the host param
// piped-proxy needs) is left byte-for-byte untouched. Non-piped-proxy URLs
// (e.g. LBRY/odycdn mirror copies) pass through unchanged.

function proxyStreamUrl(url: string): string {
  try {
    const parsed = new URL(url)
    if (parsed.pathname === '/videoplayback' && parsed.hostname === 'piped-proxy') {
      return `/api/videoplayback${parsed.search}`
    }
  } catch {}
  return url
}

function proxyVideoStreams(video: VideoDetail): VideoDetail {
  return {
    ...video,
    formatStreams: video.formatStreams?.map(s => ({ ...s, url: proxyStreamUrl(s.url) })) ?? [],
    adaptiveFormats: video.adaptiveFormats?.map(s => ({ ...s, url: proxyStreamUrl(s.url) })) ?? [],
  }
}

// ── Trending / video / playback ───────────────────────────────────────────────

export async function getTrending(region = 'US'): Promise<Video[]> {
  const data = await pipedFetch(`trending`, { region }) as InCards
  return filterVideos(mapVideoCards(data))
}

// ── Explore ───────────────────────────────────────────────────────────────────

// Explore categories. Every category is search-backed: a fixed query + filter
// that surfaces that category's current top videos and paginates via Piped's
// nextpage token (the cursor bridge below). This is what fixes the old "same
// videos in every tab" bug — each category resolves to a distinct query instead
// of the one shared trending feed.
// 'trending' is special: page 1 is Piped's real region-wide /trending feed, and
// deeper pages fall back to this popular search so the tab keeps scrolling
// (Piped /trending itself has no pagination).
// NB: every category uses the plain `videos` filter, not `music_videos` etc.
// Piped strips uploaderUrl/uploaderAvatar from the specialised filters, which
// left music cards with no channel link or avatar; `videos` keeps both.
const TRENDING_FALLBACK = { q: 'trending', filter: 'videos' }
const EXPLORE_QUERIES: Record<string, { q: string; filter: string }> = {
  music: { q: 'new music videos', filter: 'videos' },
  movies: { q: 'movie trailer', filter: 'videos' },
  gaming: { q: 'gaming', filter: 'videos' },
  news: { q: 'news today', filter: 'videos' },
  sport: { q: 'sports highlights', filter: 'videos' },
  learning: { q: 'educational', filter: 'videos' },
  fashion: { q: 'fashion lookbook', filter: 'videos' },
  podcasts: { q: 'podcast', filter: 'videos' },
  tech: { q: 'tech reviews', filter: 'videos' },
}

// Per-category search cursor: remembers the continuation token so sequential
// page requests follow Piped's nextpage chain. Same page→token bridge idea as
// pageCursors, scoped to the explore categories.
const exploreCursors = new Map<string, { page: number; nextpage: string | null }>()

/**
 * One page of an explore category.
 *  - 'trending' page 1 → Piped /trending; deeper pages → popular search fallback.
 *  - every other tab   → a category search that paginates via the nextpage cursor.
 * Returns filtered video cards plus whether another page is available.
 */
export async function getExploreFeed(
  category = 'trending',
  page = 1,
): Promise<{ videos: Video[]; hasMore: boolean }> {
  // Trending's first page is the genuine /trending feed; hasMore stays true so
  // the grid keeps loading into the search fallback below.
  if (category === 'trending' && page <= 1) {
    try {
      const data = await pipedFetch(`trending`, { region: 'US' }, 300) as InCards
      return { videos: filterVideos(mapExploreCards(data)), hasMore: true }
    } catch {
      return { videos: [], hasMore: false }
    }
  }

  const spec = category === 'trending' ? TRENDING_FALLBACK : EXPLORE_QUERIES[category]
  if (!spec) return { videos: [], hasMore: false }
  const key = `explore:${category}`
  // Map the explore page onto the search's own 1-based pagination. Trending
  // spent page 1 on the /trending feed, so its search starts at explore page 2.
  const searchPage = category === 'trending' ? page - 1 : page
  try {
    let data: InSearch
    if (searchPage <= 1) {
      data = await pipedFetch(`search`, { q: spec.q, filter: spec.filter }, 300) as InSearch
    } else {
      const cur = exploreCursors.get(key)
      if (!cur || cur.page !== searchPage - 1 || !cur.nextpage) return { videos: [], hasMore: false }
      data = await pipedFetch(`nextpage/search`, { nextpage: cur.nextpage, q: spec.q, filter: spec.filter }, 300) as InSearch
    }
    const nextpage = data.nextpage ?? null
    exploreCursors.set(key, { page: searchPage, nextpage })
    return { videos: filterVideos(mapExploreCards(data.items)), hasMore: nextpage != null }
  } catch {
    return { videos: [], hasMore: false }
  }
}

// Grid cards only need a video's metadata (title, thumbnail, duration, views,
// author) — all effectively immutable — so when resolving cards we cache the
// /streams response. Playback paths (watch/dash) leave `revalidate` at 0 so they
// always mint fresh, unexpired stream URLs. A single /streams extraction is
// 2-4s, so this is what makes grids that re-resolve popular ids feel instant.
const CARD_TTL = 1800

export async function getVideo(
  id: string,
  revalidate = 0,
  config?: ProviderConfig,
): Promise<VideoDetail> {
  // Routed through the provider layer (default: Piped primary, yt-dlp fallback).
  // Providers return piped-proxy-shaped stream URLs; proxyVideoStreams rewrites
  // them to /api/videoplayback uniformly.
  const v = await buildRouter(config).getVideo(id, { revalidate })
  if (!v) throw new Error(`getVideo(${id}) → no provider returned a playable video`)
  return proxyVideoStreams(v)
}

/** Estimated dislike count from the Return YouTube Dislike archive — YouTube
 *  (and therefore Piped) no longer expose a public dislike count. Best-effort:
 *  returns 0 if the service is slow/unreachable so it never blocks the video. */
export async function getDislikes(id: string, revalidate = 1800): Promise<number> {
  try {
    const res = await fetch(`https://returnyoutubedislikeapi.com/votes?videoId=${id}`, {
      signal: AbortSignal.timeout(4000),
      next: { revalidate },
    })
    if (!res.ok) return 0
    const data = (await res.json()) as { dislikes?: number }
    return Math.max(0, data.dislikes ?? 0)
  } catch {
    return 0
  }
}

/**
 * Resolve the playable source for a video:
 *  - live  → Piped HLS master playlist, proxied/rewritten via /api/hls
 *  - VOD   → DASH manifest generated from adaptiveFormats at /api/dash/<id>
 *  - else  → Piped's synth-HLS, or a progressive stream as a last resort
 * Returns null when nothing playable is available.
 */
export async function playbackSource(video: VideoDetail): Promise<PlaybackSource | null> {
  if (video.liveNow && video.hlsUrl) {
    return { src: `/api/hls?url=${encodeURIComponent(video.hlsUrl)}`, type: 'application/x-mpegURL' }
  }
  if (video.adaptiveFormats?.length) {
    return { src: `/api/dash/${video.videoId}`, type: 'application/dash+xml' }
  }
  if (video.hlsUrl) {
    return { src: `/api/hls?url=${encodeURIComponent(video.hlsUrl)}`, type: 'application/x-mpegURL' }
  }
  if (video.formatStreams?.length) {
    return { src: video.formatStreams[0].url, type: video.formatStreams[0].type.split(';')[0] }
  }
  return null
}

// ── Channel ──────────────────────────────────────────────────────────────────

export async function getChannel(id: string): Promise<Channel> {
  return mapChannel(await pipedFetch(`channel/${id}`) as Parameters<typeof mapChannel>[0])
}

const CHANNEL_VIDEO_LIMIT = 15

/** Recent uploads for a channel (first page only) — used by the channel Home
 * tab and the subscriptions feed. The dedicated Videos tab paginates via
 * getChannelUploads. */
export async function getChannelVideos(id: string, page = 1): Promise<{ videos: Video[] }> {
  if (page > 1) return { videos: [] }
  try {
    const c = await pipedFetch(`channel/${id}`, undefined, 300) as InChannel
    const { items } = mapChannelUploads(c)
    return { videos: filterVideos(items).slice(0, CHANNEL_VIDEO_LIMIT) }
  } catch {
    return { videos: [] }
  }
}

// Sequential page→token bridge. ChannelVideos/ChannelLive request pages in order
// (1, 2, 3…); we remember the continuation token produced for each resource so
// the next page can follow it. A page request out of sequence (or after a miss)
// returns empty rather than guessing.
const pageCursors = new Map<string, { page: number; nextpage: string | null }>()

/** Piped channels only expose newest-first uploads, so the legacy sort param
 * (latest/popular/oldest) is accepted for call-site compatibility but ignored. */
export type ChannelVideoSort = 'latest' | 'popular' | 'oldest'

export async function getChannelUploads(
  id: string,
  _sort: ChannelVideoSort = 'latest',
  page = 1,
): Promise<{ videos: Video[]; hasMore: boolean }> {
  const key = `uploads:${id}`
  try {
    let mapped: { items: MappedVideo[]; nextpage: string | null }
    if (page <= 1) {
      const c = await pipedFetch(`channel/${id}`, undefined, 300) as InChannel
      mapped = mapChannelUploads(c)
    } else {
      const cur = pageCursors.get(key)
      if (!cur || cur.page !== page - 1 || !cur.nextpage) return { videos: [], hasMore: false }
      const c = await pipedFetch(`nextpage/channel/${id}`, { nextpage: cur.nextpage }, 300) as InChannel
      mapped = mapChannelUploads(c)
    }
    pageCursors.set(key, { page, nextpage: mapped.nextpage })
    return { videos: filterVideos(mapped.items), hasMore: mapped.nextpage != null }
  } catch {
    return { videos: [], hasMore: false }
  }
}

/** Find a channel tab by a name pattern and resolve its first page of items. */
async function getChannelTab(id: string, namePattern: RegExp): Promise<MappedVideo[]> {
  const c = await pipedFetch(`channel/${id}`, undefined, 300) as InChannel
  const tab = c.tabs?.find(t => namePattern.test(t.name ?? ''))
  if (!tab?.data) return []
  const data = await pipedFetch(`channels/tabs`, { data: tab.data }, 300) as InTabs
  return mapVideoCards(data.content)
}

/** A channel's live streams (the livestreams tab, first page). Any currently-
 * broadcasting stream is floated to the front. */
export async function getChannelLive(id: string, page = 1): Promise<{ videos: Video[]; hasMore: boolean }> {
  if (page > 1) return { videos: [], hasMore: false }
  try {
    const videos = filterVideos(await getChannelTab(id, /live/i))
    return { videos: [...videos].sort((a, b) => Number(Boolean(b.liveNow)) - Number(Boolean(a.liveNow))), hasMore: false }
  } catch {
    return { videos: [], hasMore: false }
  }
}

/** Playlists shown on a channel's Playlists tab. Empty array on failure. */
export async function getChannelPlaylists(id: string): Promise<ChannelPlaylist[]> {
  try {
    const c = await pipedFetch(`channel/${id}`, undefined, 300) as InChannel
    const tab = c.tabs?.find(t => /playlist/i.test(t.name ?? ''))
    if (!tab?.data) return []
    const data = await pipedFetch(`channels/tabs`, { data: tab.data }, 300) as { content?: InPlaylistItem[] }
    return (data.content ?? []).map(mapChannelPlaylist).filter(p => p.playlistId)
  } catch {
    return []
  }
}

// ── Playlists ──────────────────────────────────────────────────────────────────

/** Full playlist with its videos (first page). Shorts/non-English entries are
 * filtered out like every other feed.
 *
 * `timeoutMs` lets non-essential callers (e.g. the channel Home tab's playlist
 * rows) fail fast instead of waiting out the default upstream timeout — playlist
 * extraction on the current Piped backend can stall, and a secondary row isn't
 * worth blocking a whole page render on. */
export async function getPlaylist(
  playlistId: string,
  timeoutMs?: number,
  config?: ProviderConfig,
): Promise<PlaylistDetail | null> {
  try {
    // Routed through the provider layer (default: yt-dlp primary, Piped
    // fallback). Shorts/non-English filtering stays here so it applies whichever
    // provider answered.
    const detail = await buildRouter(config).getPlaylist(playlistId, { timeoutMs })
    if (!detail) return null
    return { ...detail, videos: filterVideos(detail.videos) }
  } catch {
    return null
  }
}

// ── Search ──────────────────────────────────────────────────────────────────

export async function search(
  query: string,
  params: Record<string, string> = {},
  config?: ProviderConfig,
): Promise<SearchResult[]> {
  const results = await buildRouter(config).search(query, params)
  return filterSearchResults(results)
}

/** Autocomplete suggestions for the search box. Piped's /suggestions returns a
 * flat array of query strings; cap the list so the dropdown stays compact. */
export async function getSearchSuggestions(query: string): Promise<string[]> {
  const q = query.trim()
  if (!q) return []
  try {
    const data = await pipedFetch(`suggestions`, { query: q }, 0) as unknown
    return Array.isArray(data) ? data.filter((s): s is string => typeof s === 'string').slice(0, 12) : []
  } catch {
    return []
  }
}

/** Search within a single channel. Piped has no channel-scoped search, so we run
 * a global search and keep video rows attributed to this channel. */
export async function searchChannel(id: string, q: string): Promise<SearchResult[]> {
  if (!q.trim()) return []
  try {
    const data = await pipedFetch(`search`, { q, filter: 'videos' }, 0) as InSearch
    const rows = mapSearch(data).items.filter(r => r.type !== 'video' || r.authorId === id)
    return filterSearchResults(rows)
  } catch {
    return []
  }
}

// ── Comments ──────────────────────────────────────────────────────────────────

// CommentsSection asks for an increasing cumulative `limit`; Piped pages by
// token. Accumulate token pages per video and serve a prefix of the growing
// list. A small cap keeps the cache from growing unbounded.
const commentCache = new Map<string, { comments: Comment[]; nextpage: string | null; total: number | null }>()

export async function getComments(videoId: string, limit = 20, _sort: 'top' | 'new' = 'top') {
  let entry = commentCache.get(videoId)
  if (!entry) {
    const data = await pipedFetch(`comments/${videoId}`, undefined, 0) as InComments
    const m = mapComments(data)
    if (m.disabled) return { comments: [], commentCount: 0, hasMore: false }
    entry = { comments: m.comments, nextpage: m.nextpage, total: m.commentCount }
    if (commentCache.size > 50) commentCache.clear()
    commentCache.set(videoId, entry)
  }
  while (entry.comments.length < limit && entry.nextpage) {
    const data = await pipedFetch(`nextpage/comments/${videoId}`, { nextpage: entry.nextpage }, 0) as InComments
    const m = mapComments(data)
    entry.comments = [...entry.comments, ...m.comments]
    entry.nextpage = m.nextpage
  }
  return {
    comments: entry.comments.slice(0, limit),
    commentCount: entry.total,
    hasMore: entry.comments.length > limit || entry.nextpage != null,
  }
}

/** A comment's replies, fetched on demand from the opaque `repliesToken` Piped
 * hands back per comment. Replies come down the same `nextpage/comments` path as
 * top-level pagination; we map them with the same shape so the UI renders a
 * reply identically to a comment. */
export async function getCommentReplies(videoId: string, token: string) {
  const data = await pipedFetch(`nextpage/comments/${videoId}`, { nextpage: token }, 0) as InComments
  const m = mapComments(data)
  return { comments: m.comments, nextpage: m.nextpage }
}

// ── Rec engine + feeds ─────────────────────────────────────────────────────────

/** Rec engine: returns { video_ids, source, cards } scoped to a profile when
 * given. `cards[i]` is the render-ready card for `video_ids[i]` (null until the
 * corpus backfill fills it), letting callers skip the per-video /streams fetch. */
export async function getRecommendationIds(
  limit = 20,
  profileId?: string,
  exclude?: string[],
): Promise<{ video_ids: string[]; source: string; cards?: (RecCard | null)[] }> {
  const url = new URL(`${BACKEND}/recommendations`)
  url.searchParams.set('limit', String(limit))
  if (profileId) url.searchParams.set('profile_id', profileId)
  // Recently-shown ids (from the caller's cookie) so the first feed skips
  // repeats instead of waiting for the backend's after-the-fact dedup.
  if (exclude?.length) url.searchParams.set('exclude', exclude.join(','))
  const res = await fetch(url.toString(), { next: { revalidate: 0 } })
  if (!res.ok) throw new Error('Backend unavailable')
  return res.json()
}

/**
 * Resolve recommended ids to full videos. Paint straight from the rec engine's
 * render-ready cards; only ids whose card hasn't been backfilled yet fall back to
 * a (cached) /streams fetch. Same Shorts/non-English filtering as before, so the
 * card path can't sneak filtered content through.
 */
export async function resolveRecVideos(video_ids: string[], cards?: (RecCard | null)[]): Promise<Video[]> {
  const built = new Map<string, Video>()
  const missing: string[] = []
  video_ids.forEach((id, i) => {
    const card = cards?.[i]
    if (card && card.title) built.set(id, cardToVideo(card))
    else missing.push(id)
  })

  if (missing.length) {
    const results = await Promise.allSettled(missing.map(id => getVideo(id, CARD_TTL)))
    results.forEach((r, i) => {
      if (r.status === 'fulfilled') built.set(missing[i], r.value)
    })
  }

  // Preserve the rec engine's ordering.
  const ordered = video_ids.map(id => built.get(id)).filter((v): v is Video => v != null)
  return filterVideos(ordered)
}

// Saved/library rows store only an id plus whatever minimal metadata was known
// when the user saved the video (title/author/length). resolveSavedRows turns
// them into full Video objects for rich, feed-style rendering.
export type SavedRow = {
  video_id: string
  title?: string | null
  author?: string | null
  length_seconds?: number | null
}

// Last-resort Video built from the stored row when neither the card store nor a
// /streams fetch yields metadata — so a saved item never vanishes from its list
// just because lookup failed. Thumbnail is still reconstructed from the id;
// avatar/views/published are absent and the row degrades gracefully.
function stubVideo(row: SavedRow): Video {
  return cardToVideo({
    videoId: row.video_id,
    title: row.title ?? '',
    author: row.author ?? '',
    authorId: '',
    lengthSeconds: row.length_seconds ?? null,
    avatar: '',
    publishedText: '',
    views: null,
    published: null,
  })
}

/**
 * Resolve library/history rows to full Videos. Paints from the rec engine's
 * render-ready cards first (one batched /cards call), falls back to a (cached)
 * /streams fetch for ids the corpus hasn't filled, and finally to a stub built
 * from the stored row. Order is preserved and every row yields a Video — unlike
 * the feed resolvers, nothing is filtered out, since these are lists the user
 * curated deliberately.
 */
export async function resolveSavedRows(rows: SavedRow[]): Promise<Video[]> {
  if (!rows.length) return []
  const ids = Array.from(new Set(rows.map(r => r.video_id)))
  const built = new Map<string, Video>()

  let cards: Record<string, RecCard | null> = {}
  try {
    const res = await fetch(`${BACKEND}/cards`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ video_ids: ids }),
      next: { revalidate: 0 },
    })
    if (res.ok) cards = ((await res.json()) as { cards?: Record<string, RecCard | null> }).cards ?? {}
  } catch {
    // Card store unreachable — fall through to per-video fetch / stub.
  }

  const missing: string[] = []
  for (const id of ids) {
    const card = cards[id]
    if (card && card.title) built.set(id, cardToVideo(card))
    else missing.push(id)
  }

  if (missing.length) {
    const results = await Promise.allSettled(missing.map(id => getVideo(id, CARD_TTL)))
    results.forEach((r, i) => {
      if (r.status === 'fulfilled') built.set(missing[i], r.value)
    })
  }

  return rows.map(r => built.get(r.video_id) ?? stubVideo(r))
}

/**
 * Algorithm-only feed for the home page: personalized recommendations for the
 * given profile, resolved to full video metadata. Returns [] on cold start or
 * failure — the home page intentionally does NOT fall back to trending.
 */
export async function getRecommendedVideos(limit = 24, profileId?: string, exclude?: string[]): Promise<Video[]> {
  try {
    const { video_ids, source, cards } = await getRecommendationIds(limit, profileId, exclude)
    if (source === 'trending' || !video_ids.length) return []
    return resolveRecVideos(video_ids, cards)
  } catch {
    return []
  }
}

/**
 * Latest uploads from the profile's subscribed channels, newest first.
 * Each channel contributes up to `perChannel` videos; failed channels are skipped.
 */
export async function getSubscriptionVideos(channelIds: string[], perChannel = 4): Promise<Video[]> {
  if (!channelIds.length) return []
  const results = await Promise.allSettled(channelIds.map(id => getChannelVideos(id)))
  return filterVideos(
    results
      .flatMap(r => (r.status === 'fulfilled' ? (r.value.videos ?? []).slice(0, perChannel) : []))
      .filter(v => isValidVideoId(v?.videoId)),
  )
    .sort((a, b) => (b.published ?? 0) - (a.published ?? 0))
}

/**
 * Initial "up next" list for the watch page.
 *
 * Leads with the current video's own related videos (Piped relatedStreams —
 * YouTube's real related graph, so suggestions are about what's playing), woven
 * with a few general personalised picks so the rail still feels personal. The
 * RelatedFeed client component then continues this infinitely, seeded off the
 * current video (see the backend `/recommendations?seed=` path).
 */
const RELATED_GENERAL_MIX = 6

export async function getRelatedVideos(
  video: VideoDetail,
  profileId?: string,
  limit = 20,
): Promise<Video[]> {
  const related = filterVideos(video.recommendedVideos ?? []).filter(
    v => v.videoId !== video.videoId,
  )

  // General personalised picks to enrich the video-based list. Best-effort —
  // empty on cold start / failure, in which case the list is purely related.
  let general: Video[] = []
  try {
    general = (await getRecommendedVideos(RELATED_GENERAL_MIX, profileId)).filter(
      v => v.videoId !== video.videoId,
    )
  } catch {
    general = []
  }

  // Video-based first, with a general pick woven in after every few related
  // ones, de-duped by id.
  const out: Video[] = []
  const seen = new Set<string>([video.videoId])
  let ri = 0
  let gi = 0
  while ((ri < related.length || gi < general.length) && out.length < limit) {
    for (let k = 0; k < 3 && ri < related.length; k++) {
      const v = related[ri++]
      if (!seen.has(v.videoId)) {
        seen.add(v.videoId)
        out.push(v)
      }
    }
    if (gi < general.length) {
      const v = general[gi++]
      if (!seen.has(v.videoId)) {
        seen.add(v.videoId)
        out.push(v)
      }
    }
  }
  return out.slice(0, limit)
}

/**
 * Homepage feed: recs from backend → fetch metadata from Piped.
 * Falls back to trending on cold start or error.
 */
export async function getHomeFeed(limit = 20): Promise<{ videos: Video[]; source: string }> {
  try {
    const { video_ids, source, cards } = await getRecommendationIds(limit)
    if (!video_ids.length) throw new Error('empty')

    const videos = await resolveRecVideos(video_ids, cards)

    if (!videos.length) throw new Error('all metadata fetches failed')
    return { videos, source }
  } catch {
    try {
      const videos = await getTrending()
      return { videos, source: 'trending' }
    } catch {
      return { videos: [], source: 'unavailable' }
    }
  }
}
