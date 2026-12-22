import { query } from '@/lib/pg'
import { getChannelUploads, getRecommendationIds } from '@/lib/server-api'
import { getBestAvatar } from '@/lib/utils'
import type { Video, VideoThumbnail } from '@/lib/types'

export interface SubRow {
  channel_id: string
  author: string | null
  avatar: string | null
}

export interface SubscriptionBatch {
  subs: SubRow[]
  // One page's worth of ranked subscription uploads.
  batch: Video[]
  // channel_id → freshly-derived avatar proxy URL (stored column is stale/expired).
  avatars: Record<string, string>
}

// Per-batch quota: each channel contributes at least BASE videos to every page,
// and the channels you watch most earn up to MAX_EXTRA more — so less-watched
// channels stay proportionally thinner in every batch, not just overall.
const BASE_QUOTA = 3
const MAX_EXTRA = 12
// How many personalized rec ids to pull purely to bias the ranking (ids only — no
// metadata refetch, so this stays cheap).
const REC_SAMPLE = 80
// Safety ceiling so a runaway scroll can't walk a channel forever.
export const MAX_PAGE = 25
// Watched past this fraction of its duration → treated as finished and kept out
// of the subscription feed, mirroring the rec engine's COMPLETION_THRESHOLD so a
// completed video doesn't resurface on the home grid from either half.
const COMPLETION_THRESHOLD = 0.75

// Ranking weights: channel affinity (how much you watch a channel) leads, recency
// keeps the feed fresh, and the rec engine nudges videos it thinks you'll like up.
const W_AFFINITY = 0.5
const W_RECENCY = 0.32
const W_REC = 0.18

const isValidId = (id?: string) => /^[\w-]{11}$/.test(id ?? '')

/**
 * Fetch a single page of a channel's uploads. getChannelUploads paginates via an
 * internal page→token cursor, so we must walk pages 1..page in order each call
 * (upstream responses are cached, so the walk is cheap on repeat). Piped's
 * `nextpage` channel responses drop the top-level avatarUrl, so deeper-page cards
 * arrive without an uploader thumbnail — we capture the avatar from page 1 and
 * backfill it onto every card so they don't collapse to initials.
 */
async function fetchChannelPage(id: string, page: number): Promise<{ videos: Video[]; avatar: VideoThumbnail[] }> {
  let avatar: VideoThumbnail[] = []
  let pageVideos: Video[] = []
  for (let p = 1; p <= page; p++) {
    const { videos, hasMore } = await getChannelUploads(id, 'latest', p)
    if (p === 1) {
      const found = videos.find(v => v?.authorThumbnails?.length)?.authorThumbnails
      if (found) avatar = found
    }
    if (p === page) pageVideos = videos
    // Channel ran out before reaching the requested page → no batch here.
    if (!hasMore && p < page) { pageVideos = []; break }
    if (!hasMore) break
  }
  const withAvatar = avatar.length
    ? pageVideos.map(v => (v.authorThumbnails?.length ? v : { ...v, authorThumbnails: avatar }))
    : pageVideos
  return { videos: withAvatar, avatar }
}

/**
 * Build one ranked page of the personalized subscription feed for a profile. Each
 * page pulls the corresponding upload page from every subscribed channel, quota-
 * weights it by watch affinity, and scores on affinity + recency + rec boost. The
 * client requests pages 1, 2, 3… on scroll (home-grid style), so the feed keeps
 * loading until the channels run out of uploads.
 */
export async function getSubscriptionFeedPage(profileId: string, page: number): Promise<SubscriptionBatch> {
  const pg = Math.max(1, Math.min(MAX_PAGE, Math.floor(page) || 1))

  const subs = await query<SubRow>(
    'SELECT channel_id, author, avatar FROM subscriptions WHERE profile_id = $1 ORDER BY author ASC',
    [profileId],
  )
  if (!subs.length) return { subs, batch: [], avatars: {} }

  // Per-channel watch affinity: how many times this profile has watched each
  // channel. watch_history.channel stores the author/display name, matching
  // subscriptions.author, so we key affinity by author name.
  const watchRows = await query<{ channel: string; n: string }>(
    `SELECT channel, COUNT(*)::text AS n
       FROM watch_history
      WHERE profile_id = $1 AND channel IS NOT NULL
      GROUP BY channel`,
    [profileId],
  )
  const affinity = new Map<string, number>()
  for (const r of watchRows) affinity.set(r.channel, Number(r.n))
  const maxCount = Math.max(1, ...subs.map(s => affinity.get(s.author ?? '') ?? 0))

  // Videos this profile has finished (watched past COMPLETION_THRESHOLD) are kept
  // out of the feed — the rec half already does this, so without it a completed
  // upload from a subscribed channel was the one place finished videos leaked
  // back onto the home grid.
  const finishedRows = await query<{ video_id: string }>(
    `SELECT video_id FROM playback_progress
      WHERE profile_id = $1 AND duration IS NOT NULL AND duration > 0
        AND position >= duration * $2`,
    [profileId, COMPLETION_THRESHOLD],
  )
  const finished = new Set(finishedRows.map(r => r.video_id))

  // In parallel: this page of each channel's uploads, plus the profile's rec ids
  // (used only to bias ranking toward videos you're likely to enjoy).
  const [channelPages, recIds] = await Promise.all([
    Promise.allSettled(subs.map(s => fetchChannelPage(s.channel_id, pg))),
    getRecommendationIds(REC_SAMPLE, profileId)
      .then(r => (r.source === 'trending' ? [] : r.video_ids))
      .catch(() => [] as string[]),
  ])
  const recRank = new Map<string, number>()
  recIds.forEach((id, i) => recRank.set(id, i))

  const seen = new Set<string>()
  const candidates: Video[] = []
  const avatars: Record<string, string> = {}
  channelPages.forEach((res, idx) => {
    if (res.status !== 'fulfilled') return
    const sub = subs[idx]
    const author = sub.author ?? ''
    const { videos, avatar } = res.value
    const fresh = getBestAvatar(avatar)
    if (fresh) avatars[sub.channel_id] = fresh

    const count = affinity.get(author) ?? 0
    const quota = BASE_QUOTA + Math.round((count / maxCount) * MAX_EXTRA)
    const picks = videos.filter(v => isValidId(v?.videoId) && !finished.has(v.videoId)).slice(0, quota)
    for (const v of picks) {
      if (!seen.has(v.videoId)) {
        seen.add(v.videoId)
        candidates.push(v)
      }
    }
  })

  // Score + sort within the batch (home appends batches without global re-ranking,
  // so per-batch ranking keeps the same behaviour).
  const pubs = candidates.map(v => v.published ?? 0)
  const minPub = pubs.length ? Math.min(...pubs) : 0
  const maxPub = pubs.length ? Math.max(...pubs) : 0
  const span = Math.max(1, maxPub - minPub)

  const batch = candidates
    .map(v => {
      const aff = (affinity.get(v.author ?? '') ?? 0) / maxCount
      const recency = ((v.published ?? 0) - minPub) / span
      const recBoost = recRank.has(v.videoId) ? 1 - recRank.get(v.videoId)! / REC_SAMPLE : 0
      const score = W_AFFINITY * aff + W_RECENCY * recency + W_REC * recBoost
      return { v, score }
    })
    .sort((a, b) => b.score - a.score)
    .map(x => x.v)

  return { subs, batch, avatars }
}
