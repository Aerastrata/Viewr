/**
 * One muxed HLS segment for the VOD playlist (sibling `../../route.ts`).
 *
 * `ffmpeg -c copy` slices [i*SEG, (i+1)*SEG] of the chosen AVC1 video + AAC audio
 * into an MPEG-TS segment (no re-encode — cheap). `-ss` before each input is a
 * fast keyframe seek; `-copyts` keeps source timestamps so segments line up on
 * the global timeline. ffmpeg ships in the frontend container.
 *
 * NOTE: copy-mode segment boundaries snap to the nearest source keyframe, so
 * joins may need tuning (segment length vs GOP) or a re-encode fallback if the
 * player shows hiccups at boundaries — verify after deploy.
 */
import { type NextRequest, NextResponse } from 'next/server'
import { spawn } from 'node:child_process'
import { Readable } from 'node:stream'
import { getVideo } from '@/lib/server-api'
import type { VideoStream } from '@/lib/types'
import { SEG_SECONDS } from '@/lib/hls'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const PIPED_PROXY = process.env.PIPED_PROXY_URL ?? 'http://piped-proxy:8080'
const num = (v: string | number | null | undefined): number => Number(v ?? 0) || 0
const heightOf = (f: VideoStream): number => num((f.size ?? '0x0').split('x')[1])

/** A proxied `/api/videoplayback?…` URL → a server-fetchable piped-proxy URL. */
function fetchable(url: string): string {
  const q = url.indexOf('?')
  return `${PIPED_PROXY}/videoplayback${q >= 0 ? url.slice(q) : ''}`
}

function bestVideo(formats: VideoStream[], height: number): VideoStream | undefined {
  const vids = formats.filter(
    f => f.type.startsWith('video/') && f.url && f.type.includes('avc1'),
  )
  if (!vids.length) return undefined
  const atOrBelow = vids.filter(f => heightOf(f) <= height)
  const pool = atOrBelow.length ? atOrBelow : vids
  return pool.reduce((a, b) => (heightOf(b) >= heightOf(a) ? b : a))
}

function bestAudio(formats: VideoStream[]): VideoStream | undefined {
  const aac = formats.filter(
    f => f.type.startsWith('audio/') && f.url && f.type.includes('mp4a'),
  )
  const pool = aac.length
    ? aac
    : formats.filter(f => f.type.startsWith('audio/') && f.url)
  return pool.sort((a, b) => num(a.bitrate) - num(b.bitrate)).pop()
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ videoId: string; i: string }> },
) {
  const { videoId, i } = await params
  const idx = Math.max(0, num(i))
  const height = num(req.nextUrl.searchParams.get('height')) || 720

  let video
  try {
    video = await getVideo(videoId, 600)
  } catch {
    return new NextResponse('Video not found', { status: 404 })
  }

  const formats = video.adaptiveFormats ?? []
  const v = bestVideo(formats, height)
  const a = bestAudio(formats)
  if (!v || !a) return new NextResponse('No muxable formats', { status: 422 })

  const start = idx * SEG_SECONDS
  const args = [
    '-loglevel', 'error', '-nostdin',
    '-ss', String(start), '-i', fetchable(v.url),
    '-ss', String(start), '-i', fetchable(a.url),
    '-t', String(SEG_SECONDS),
    '-map', '0:v:0', '-map', '1:a:0',
    '-c', 'copy', '-copyts',
    '-muxdelay', '0', '-muxpreload', '0',
    '-f', 'mpegts', 'pipe:1',
  ]

  const proc = spawn('ffmpeg', args, { stdio: ['ignore', 'pipe', 'pipe'] })
  let err = ''
  proc.stderr.on('data', d => {
    err += String(d)
  })
  proc.on('close', code => {
    if (code) console.error(`[hls seg ${videoId}/${idx}] ffmpeg ${code}: ${err.slice(-300)}`)
  })
  proc.on('error', e => console.error('[hls] ffmpeg spawn failed', e))
  req.signal.addEventListener('abort', () => proc.kill('SIGKILL'))

  return new NextResponse(Readable.toWeb(proc.stdout) as ReadableStream, {
    status: 200,
    headers: {
      'content-type': 'video/mp2t',
      'cache-control': 'private, max-age=3600',
    },
  })
}
