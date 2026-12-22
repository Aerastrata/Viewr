/**
 * On-the-fly HLS VOD playlist for the app's player (media_kit).
 *
 * YouTube 1080p is split video+audio (DASH), which libmpv starts slowly (it
 * grabs a large first sub-segment) and fvp can't open at all. HLS fixes both:
 * a media playlist of short segments means the player fetches only a ~6s first
 * segment (fast start) and can jump to any segment (seekable) — YouTube-grade.
 *
 * This route emits the .m3u8 computed straight from the video duration; each
 * segment is muxed on demand by the sibling `seg/[i]` route. `?height=N` selects
 * the tier. No ffmpeg here — just text — so the playlist returns instantly.
 */
import { type NextRequest, NextResponse } from 'next/server'
import { getVideo } from '@/lib/server-api'
import { SEG_SECONDS } from '@/lib/hls'

export const dynamic = 'force-dynamic'

const PLAYLIST_TTL = 600

const num = (v: string | number | null | undefined): number => Number(v ?? 0) || 0

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ videoId: string }> },
) {
  const { videoId } = await params
  const height = num(req.nextUrl.searchParams.get('height')) || 720

  let video
  try {
    video = await getVideo(videoId, PLAYLIST_TTL)
  } catch {
    return new NextResponse('Video not found', { status: 404 })
  }

  const duration = video.lengthSeconds || 0
  if (duration <= 0) return new NextResponse('No duration', { status: 422 })

  const count = Math.ceil(duration / SEG_SECONDS)
  const lines = [
    '#EXTM3U',
    '#EXT-X-VERSION:3',
    '#EXT-X-PLAYLIST-TYPE:VOD',
    `#EXT-X-TARGETDURATION:${SEG_SECONDS}`,
    '#EXT-X-MEDIA-SEQUENCE:0',
    '#EXT-X-INDEPENDENT-SEGMENTS',
  ]
  for (let i = 0; i < count; i++) {
    const segLen = i === count - 1 ? duration - i * SEG_SECONDS : SEG_SECONDS
    lines.push(`#EXTINF:${segLen.toFixed(3)},`)
    // Absolute-path segment URL — resolves against the server origin regardless
    // of the playlist path, and the player forwards the auth header to it.
    lines.push(`/api/hls-vod/${videoId}/seg/${i}?height=${height}`)
  }
  lines.push('#EXT-X-ENDLIST')

  return new NextResponse(lines.join('\n'), {
    status: 200,
    headers: {
      'content-type': 'application/vnd.apple.mpegurl',
      'cache-control': 'private, max-age=300',
    },
  })
}
