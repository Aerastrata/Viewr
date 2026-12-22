import { notFound } from 'next/navigation'
import { getVideo } from '@/lib/server-api'
import { ShortsPlayer } from '@/components/player/ShortsPlayer'
import type { ShortItem } from '@/lib/types'

interface Props {
  params: Promise<{ id: string }>
}

export const revalidate = 0

// Dedicated vertical Shorts player. The opened Short is resolved server-side for
// its metadata (title/author/avatar/thumbnail); the client feed then pulls the
// subscription Shorts queue to scroll through.
export default async function ShortsWatchPage({ params }: Props) {
  const { id } = await params
  let video
  try {
    // Cache the metadata extraction briefly: this and the player's /api/dash
    // call both hit /streams, so a short TTL lets them share one extraction and
    // makes opening a not-yet-loaded short fast. Stream URLs stay valid for hours.
    video = await getVideo(id, 600)
  } catch {
    notFound()
  }

  const initial: ShortItem = {
    videoId: video.videoId,
    title: video.title,
    author: video.author,
    authorId: video.authorId,
    avatar: video.authorThumbnails?.[0]?.url ?? '',
    thumbnail: video.videoThumbnails?.find(t => t.quality === 'maxres')?.url ?? video.videoThumbnails?.[0]?.url ?? '',
    views: video.viewCount,
  }

  return <ShortsPlayer initial={initial} />
}
