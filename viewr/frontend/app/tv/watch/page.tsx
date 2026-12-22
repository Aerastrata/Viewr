import { notFound } from 'next/navigation'
import { getVideo, playbackSource } from '@/lib/server-api'
import { TVPlayerClient } from '@/components/tv/TVPlayerClient'
import { WatchLogger } from '@/components/ui/WatchLogger'
import { toImageProxy } from '@/lib/utils'

interface Props {
  searchParams: Promise<{ v?: string }>
}

export const revalidate = 0

export default async function TVWatchPage({ searchParams }: Props) {
  const { v: id } = await searchParams
  if (!id) notFound()

  let video
  try {
    video = await getVideo(id)
  } catch {
    notFound()
  }

  const source = await playbackSource(video)
  const poster = toImageProxy(
    video.videoThumbnails?.find(t => t.quality === 'maxresdefault')?.url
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
      <TVPlayerClient
        videoId={video.videoId}
        title={video.title}
        author={video.author}
        src={source?.src}
        type={source?.type}
        poster={poster}
      />
    </>
  )
}
