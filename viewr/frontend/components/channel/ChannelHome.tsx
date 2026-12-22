import { VideoRow } from './VideoRow'
import type { Video } from '@/lib/types'

export interface HomeRow {
  title: string
  playlistId: string
  videos: Video[]
}

interface ChannelHomeProps {
  channelName: string
  videos: Video[]
  homeRows: HomeRow[]
  authorAvatar?: string
}

// The channel landing tab: a "For you" shelf of the latest uploads followed by
// one shelf per featured playlist, mirroring YouTube's channel Home layout.
export function ChannelHome({ channelName, videos, homeRows, authorAvatar }: ChannelHomeProps) {
  const hasContent = videos.length > 0 || homeRows.length > 0
  if (!hasContent) {
    return <p className="py-12 text-center text-yt-text-muted">{channelName} hasn’t published anything yet.</p>
  }

  return (
    <div>
      {videos.length > 0 && <VideoRow title="For you" videos={videos.slice(0, 12)} authorAvatar={authorAvatar} />}
      {homeRows.map(row => (
        <VideoRow
          key={row.playlistId}
          title={row.title}
          videos={row.videos}
          href={`/yt-playlist/${row.playlistId}`}
          hrefLabel="Play all"
          authorAvatar={authorAvatar}
        />
      ))}
    </div>
  )
}
