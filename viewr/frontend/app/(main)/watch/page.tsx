import { notFound } from 'next/navigation'
import Link from 'next/link'
import { getVideo, getRelatedVideos, playbackSource } from '@/lib/server-api'
import { query } from '@/lib/pg'
import { getServerProfileId } from '@/lib/profile-server'
import { VideoPlayer } from '@/components/player/VideoPlayer'
import { RelatedFeed } from '@/components/ui/RelatedFeed'
import { Avatar } from '@/components/ui/Avatar'
import { CommentsSection } from '@/components/ui/CommentsSection'
import { WatchLogger } from '@/components/ui/WatchLogger'
import { WatchActions } from '@/components/ui/WatchActions'
import { SubscribeButton } from '@/components/ui/SubscribeButton'
import { formatViews, formatPublished, toImageProxy, getBestAvatar } from '@/lib/utils'
import { parseDescription } from '@/lib/parse-description'

interface Props {
  searchParams: Promise<{ v?: string }>
}

export const revalidate = 0

export default async function WatchPage({ searchParams }: Props) {
  const { v: id } = await searchParams
  if (!id) notFound()

  // Fetch video detail and kick off the rec engine call in parallel
  let video
  try {
    video = await getVideo(id)
  } catch {
    notFound()
  }

  // Per-profile state for the action buttons (already liked? saved? subscribed?).
  const profileId = await getServerProfileId()

  // Initial "up next": the current video's related videos woven with a few
  // personalised picks. RelatedFeed continues it infinitely, seeded off this id.
  const related = await getRelatedVideos(video, profileId)
  const [likedRows, savedRows, subRows, progressRows] = await Promise.all([
    query('SELECT 1 FROM liked_videos WHERE profile_id = $1 AND video_id = $2', [profileId, video.videoId]),
    query('SELECT 1 FROM watch_later WHERE profile_id = $1 AND video_id = $2', [profileId, video.videoId]),
    query<{ notify_level: string }>('SELECT notify_level FROM subscriptions WHERE profile_id = $1 AND channel_id = $2', [profileId, video.authorId]),
    query<{ position: number }>('SELECT position FROM playback_progress WHERE profile_id = $1 AND video_id = $2', [profileId, video.videoId]),
  ])
  const initialLiked = likedRows.length > 0
  const initialSaved = savedRows.length > 0
  const subscribed = subRows.length > 0
  const notifyLevel = (subRows[0]?.notify_level ?? 'all') as 'all' | 'personalized' | 'none'

  // Resume from the saved position, but only if it's meaningfully into the video
  // and not effectively at the end (last 10s) — otherwise start fresh.
  const savedPos = progressRows[0]?.position ?? 0
  const len = video.lengthSeconds ?? 0
  const startTime = savedPos > 5 && (len === 0 || savedPos < len - 10) ? savedPos : 0

  const source = await playbackSource(video)
  const thumb = toImageProxy(
    video.videoThumbnails?.find(t => t.quality === 'maxres')?.url
      ?? video.videoThumbnails?.[0]?.url,
  )

  return (
    <>
      <WatchLogger
        videoId={video.videoId}
        title={video.title}
        description={video.description ?? ''}
        channel={video.author}
      />

      {/* Desktop: player + meta in a constrained left column, suggestions run
          up the full right side. Mobile: player is full-bleed on top. */}
      <div className="lg:flex lg:gap-6 lg:px-6 lg:py-4 max-w-[1600px] mx-auto">
        {/* ── Main column ─────────────────────────────────────────── */}
        <div className="lg:flex-1 min-w-0">
          {/* Player */}
          <div className="sm:px-6 sm:pt-4 lg:p-0">
            <VideoPlayer src={source?.src} type={source?.type} poster={thumb} videoId={video.videoId} startTime={startTime} className="sm:rounded-xl sm:overflow-hidden" />
          </div>

          <div className="px-4 sm:px-6 lg:px-0 pt-4">
          <h1 className="text-yt-text text-lg sm:text-xl font-semibold leading-snug">
            {video.title}
          </h1>

          <div className="flex items-center justify-between mt-3 flex-wrap gap-3">
            <div className="flex items-center gap-3">
              <Link href={`/channel/${video.authorId}`} className="flex items-center gap-3 group">
                <Avatar src={getBestAvatar(video.authorThumbnails)} name={video.author} size="md" />
                <div>
                  <p className="text-yt-text text-sm font-medium group-hover:text-white">
                    {video.author}
                  </p>
                  {video.subCountText && (
                    <p className="text-yt-text-muted text-xs">{video.subCountText} subscribers</p>
                  )}
                </div>
              </Link>
              <SubscribeButton
                channelId={video.authorId}
                author={video.author}
                avatar={getBestAvatar(video.authorThumbnails)}
                initialSubscribed={subscribed}
                initialNotifyLevel={notifyLevel}
              />
            </div>

            <WatchActions
              videoId={video.videoId}
              title={video.title}
              author={video.author}
              lengthSeconds={video.lengthSeconds ?? 0}
              likeCount={video.likeCount ?? 0}
              initialLiked={initialLiked}
              initialSaved={initialSaved}
            />
          </div>

          {/* Stats + description */}
          <div className="mt-3 p-3 rounded-xl bg-yt-bg-card">
            <p className="text-yt-text text-sm font-medium">
              {formatViews(video.viewCount)} &nbsp;·&nbsp; {formatPublished(video.published || video.publishedText)}
            </p>
            {video.description && <Description text={video.description} />}
          </div>

          {/* Mobile related — vertical "up next" list, continued infinitely */}
          {related.length > 0 && (
            <div className="mt-4 lg:hidden">
              <h2 className="text-yt-text text-sm font-medium mb-3">Up next</h2>
              <RelatedFeed initialVideos={related} seedId={video.videoId} />
            </div>
          )}

          {/* Comments */}
          <div className="mt-6">
            <h2 className="text-yt-text font-medium mb-4">Comments</h2>
            <CommentsSection videoId={video.videoId} />
          </div>
          </div>
        </div>

        {/* ── Desktop related sidebar ──────────────────────────────── */}
        <aside className="hidden lg:flex flex-col gap-2 w-96 flex-shrink-0">
          <h2 className="text-yt-text text-sm font-medium mb-3">Up next</h2>
          <RelatedFeed initialVideos={related} seedId={video.videoId} />
        </aside>
      </div>
    </>
  )
}

function Description({ text }: { text: string }) {
  return (
    <details className="mt-2 group">
      <summary className="cursor-pointer text-yt-text text-sm font-medium list-none select-none mt-1">
        <span className="group-open:hidden">Show more</span>
        <span className="hidden group-open:inline">Show less</span>
      </summary>
      <p className="text-yt-text text-sm mt-2 leading-relaxed break-words">{parseDescription(text)}</p>
    </details>
  )
}
