import Link from 'next/link'
import Image from 'next/image'
import { getBestThumbnail, formatDuration, formatViewsShort } from '@/lib/utils'
import type { Video } from '@/lib/types'

interface Props {
  video: Video
  href?: string
}

export function TVCard({ video, href }: Props) {
  const thumb = getBestThumbnail(video.videoThumbnails, 480)
  const to = href ?? `/tv/watch?v=${video.videoId}`

  return (
    <Link
      href={to}
      data-tv-item
      tabIndex={0}
      className={[
        'group flex flex-col gap-3 rounded-2xl outline-none',
        'focus:ring-4 focus:ring-white focus:scale-105',
        'transition-transform duration-150',
        'w-72 flex-shrink-0',
      ].join(' ')}
    >
      {/* Thumbnail */}
      <div className="relative aspect-video rounded-2xl overflow-hidden bg-white/10">
        <Image
          src={thumb}
          alt={video.title}
          fill
          className="object-cover"
          sizes="288px"
        />
        {video.lengthSeconds > 0 && (
          <span className="absolute bottom-2 right-2 bg-black/80 text-white text-sm rounded px-1.5 py-0.5">
            {formatDuration(video.lengthSeconds)}
          </span>
        )}
      </div>

      {/* Info */}
      <div className="px-1">
        <p className="text-white text-lg font-semibold line-clamp-2 leading-snug group-focus:text-white">
          {video.title}
        </p>
        <p className="text-white/60 text-base mt-1">{video.author}</p>
        <p className="text-white/40 text-sm">
          {formatViewsShort(video.viewCount)} · {video.publishedText}
        </p>
      </div>
    </Link>
  )
}
