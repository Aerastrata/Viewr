import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ListVideo } from 'lucide-react'
import { getPlaylist } from '@/lib/server-api'
import { VideoCard } from '@/components/ui/VideoCard'

export const revalidate = 0

interface Props {
  params: Promise<{ id: string }>
}

// View of a YouTube/Invidious playlist (channel-created), distinct from the
// user's own saved playlists at /playlist/[id].
export default async function YtPlaylistPage({ params }: Props) {
  const { id } = await params
  const playlist = await getPlaylist(id)
  if (!playlist) notFound()

  return (
    <div className="max-w-[1400px] mx-auto px-4 sm:px-6 py-6">
      <div className="mb-6">
        <h1 className="text-yt-text text-2xl sm:text-3xl font-bold">{playlist.title}</h1>
        <p className="mt-1.5 flex items-center gap-1.5 text-yt-text-muted text-sm">
          <ListVideo size={16} />
          {playlist.author && (
            <>
              <Link href={`/channel/${playlist.authorId}`} className="text-yt-text hover:underline">
                {playlist.author}
              </Link>
              {' · '}
            </>
          )}
          {playlist.videoCount} videos
        </p>
        {playlist.description && (
          <p className="mt-2 max-w-2xl text-yt-text-muted text-sm whitespace-pre-wrap line-clamp-3">
            {playlist.description}
          </p>
        )}
      </div>

      {playlist.videos.length ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
          {playlist.videos.map(v => (
            <VideoCard key={v.videoId} video={v} layout="grid" />
          ))}
        </div>
      ) : (
        <p className="py-12 text-center text-yt-text-muted">This playlist has no playable videos.</p>
      )}
    </div>
  )
}
