import Image from 'next/image'
import { notFound } from 'next/navigation'
import { BadgeCheck } from 'lucide-react'
import { getChannel, getChannelVideos, getChannelPlaylists, getPlaylist, getChannelLive } from '@/lib/server-api'
import { query } from '@/lib/pg'
import { getServerProfileId } from '@/lib/profile-server'
import { ChannelTabs } from '@/components/ui/ChannelTabs'
import { SubscribeButton } from '@/components/ui/SubscribeButton'
import { getBestAvatar, toAvatarProxy, formatViewsShort } from '@/lib/utils'
import type { Video } from '@/lib/types'

export const revalidate = 0

// How many of the channel's playlists get their videos pulled for the Home tab's
// horizontal rows. Each costs one playlist fetch, so keep it small.
const HOME_PLAYLIST_ROWS = 4

interface Props {
  params: Promise<{ id: string }>
}

export default async function ChannelPage({ params }: Props) {
  const { id } = await params
  let channel, channelVideos, playlists, live
  try {
    ;[channel, channelVideos, playlists, live] = await Promise.all([
      getChannel(id),
      getChannelVideos(id),
      getChannelPlaylists(id),
      getChannelLive(id),
    ])
  } catch {
    notFound()
  }

  const videos = channelVideos.videos ?? []

  // Build the Home tab's playlist rows: pull videos for the first few playlists.
  // These rows are secondary, so cap each fetch tightly — playlist extraction on
  // the current Piped backend can stall, and we don't want a slow row to hold up
  // the whole channel page (it would otherwise wait out the full upstream timeout).
  const rowSources = playlists.slice(0, HOME_PLAYLIST_ROWS)
  const rowDetails = await Promise.all(rowSources.map(p => getPlaylist(p.playlistId, 3000)))
  const homeRows = rowDetails
    .map((detail, i) =>
      detail && detail.videos.length
        ? { title: rowSources[i].title, playlistId: rowSources[i].playlistId, videos: detail.videos.slice(0, 12) as Video[] }
        : null,
    )
    .filter((r): r is { title: string; playlistId: string; videos: Video[] } => r !== null)

  const avatar = getBestAvatar(channel.authorThumbnails, 176)
  const banner = channel.authorBanners?.length ? toAvatarProxy(channel.authorBanners[0].url) : null
  const handle = channel.authorUrl?.match(/@[\w.-]+/)?.[0]

  const profileId = await getServerProfileId()
  const subRows = await query<{ notify_level: string }>(
    'SELECT notify_level FROM subscriptions WHERE profile_id = $1 AND channel_id = $2',
    [profileId, channel.authorId],
  )
  const subscribed = subRows.length > 0
  const notifyLevel = (subRows[0]?.notify_level ?? 'all') as 'all' | 'personalized' | 'none'

  return (
    <div className="max-w-[1400px] mx-auto pb-10">
      {/* Banner */}
      {banner && (
        <div className="px-4 sm:px-6 pt-4">
          <div className="relative w-full overflow-hidden rounded-2xl bg-yt-bg-card aspect-[6/1]">
            <Image src={banner} alt={`${channel.author} banner`} fill className="object-cover" sizes="1400px" priority />
          </div>
        </div>
      )}

      {/* Channel header */}
      <div className="px-4 sm:px-6 py-5 flex flex-col sm:flex-row sm:items-center gap-5">
        <div className="relative h-20 w-20 sm:h-32 sm:w-32 flex-shrink-0 overflow-hidden rounded-full bg-yt-bg-hover">
          {avatar
            ? <Image src={avatar} alt={channel.author} fill className="object-cover" sizes="128px" />
            : <span className="flex h-full w-full items-center justify-center text-2xl font-medium text-yt-text">{channel.author.slice(0, 2).toUpperCase()}</span>}
        </div>

        <div className="min-w-0 flex-1">
          <h1 className="flex items-center gap-1.5 text-yt-text text-2xl sm:text-4xl font-bold">
            {channel.author}
            {channel.authorVerified && <BadgeCheck size={20} className="text-yt-text-muted" aria-label="Verified" />}
          </h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-yt-text-muted text-sm">
            {handle && <span className="text-yt-text">{handle}</span>}
            <span>{formatViewsShort(channel.subCount)} subscribers</span>
            {channel.tags?.length === 0 && null}
          </div>
          {channel.description && (
            <p className="mt-2 max-w-2xl text-yt-text-muted text-sm line-clamp-2">{channel.description}</p>
          )}
          <div className="mt-3 sm:hidden">
            <SubscribeButton channelId={channel.authorId} author={channel.author} avatar={avatar} initialSubscribed={subscribed} initialNotifyLevel={notifyLevel} />
          </div>
        </div>

        <div className="hidden sm:block flex-shrink-0">
          <SubscribeButton channelId={channel.authorId} author={channel.author} avatar={avatar} initialSubscribed={subscribed} />
        </div>
      </div>

      {/* Tabs */}
      <div className="px-4 sm:px-6">
        <ChannelTabs
          channelId={channel.authorId}
          channelName={channel.author}
          description={channel.description}
          videos={videos}
          playlists={playlists}
          homeRows={homeRows}
          liveVideos={live.videos}
          liveHasMore={live.hasMore}
          authorAvatar={avatar}
        />
      </div>
    </div>
  )
}
