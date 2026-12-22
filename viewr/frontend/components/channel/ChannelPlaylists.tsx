import { PlaylistCard } from './PlaylistCard'
import type { ChannelPlaylist } from '@/lib/types'

// Grid of every playlist the channel has created.
export function ChannelPlaylists({ playlists }: { playlists: ChannelPlaylist[] }) {
  if (!playlists.length) {
    return <p className="py-12 text-center text-yt-text-muted">This channel has no public playlists.</p>
  }
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
      {playlists.map(p => (
        <PlaylistCard key={p.playlistId} playlist={p} />
      ))}
    </div>
  )
}
