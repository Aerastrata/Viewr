import Image from 'next/image'
import Link from 'next/link'
import { ListVideo } from 'lucide-react'
import { toImageProxy } from '@/lib/utils'
import type { ChannelPlaylist } from '@/lib/types'

// A single playlist tile: stacked-card thumbnail with a video-count overlay,
// linking to our internal playlist view.
export function PlaylistCard({ playlist }: { playlist: ChannelPlaylist }) {
  return (
    <Link href={`/yt-playlist/${playlist.playlistId}`} className="group flex flex-col gap-2">
      <div className="relative aspect-video rounded-xl overflow-hidden bg-yt-bg-card">
        <Image
          src={toImageProxy(playlist.playlistThumbnail)}
          alt={playlist.title}
          fill
          className="object-cover transition-transform duration-200 group-hover:scale-105"
          sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
        />
        <div className="absolute bottom-1 right-1 flex items-center gap-1 rounded bg-black/80 px-1.5 py-0.5 text-xs text-white">
          <ListVideo size={14} />
          {playlist.videoCount}
        </div>
      </div>
      <p className="text-yt-text text-sm font-medium line-clamp-2 leading-snug">{playlist.title}</p>
      <p className="text-yt-text-muted text-xs">View full playlist</p>
    </Link>
  )
}
