/**
 * Generates an MPEG-DASH manifest for a VOD from the backend's `adaptiveFormats`.
 *
 * Modern YouTube no longer exposes muxed `formatStreams`, only separate
 * video/audio `adaptiveFormats`, and the backend's own `/api/manifest/dash`
 * endpoint comes back empty in this deployment (companion limitation). We have
 * the per-format byte ranges (`init`/`index`/`clen`), so we build the manifest
 * ourselves and point each `<BaseURL>` at the `/api/videoplayback` proxy
 * (already rewritten away from googlevideo.com by `getVideo`).
 */
import { type NextRequest, NextResponse } from 'next/server'
import { getVideo } from '@/lib/server-api'
import { resolveProviderConfig } from '@/lib/providers/config'
import type { VideoStream } from '@/lib/types'

export const dynamic = 'force-dynamic'

// Cache the /streams extraction for a few minutes. The slow part of building a
// manifest is Piped's per-video extraction (~2-6s); without this, every cold
// open of a video (notably a Short the user hasn't loaded yet) pays it in full.
// Safe to cache: the googlevideo URLs the manifest carries stay valid for hours,
// far longer than this TTL, so a cache hit can never serve an expired URL. Used
// by both the watch page and the Shorts player.
const DASH_TTL = 600

function xmlEscape(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

const num = (v: number | string | undefined): number => Number(v ?? 0) || 0
const mimeOf = (type: string): string => type.split(';')[0].trim()
const codecsOf = (type: string): string => type.match(/codecs="([^"]+)"/)?.[1] ?? ''
const heightOf = (f: VideoStream): number => num((f.size ?? '0x0').split('x')[1])

/**
 * Narrow the video representations to a single one for a requested [height], so
 * libmpv (media_kit) has exactly one small rep to start rather than defaulting to
 * the largest and stalling for seconds on its first sub-segment. Picks the
 * highest representation not exceeding [height]; if none qualify (height smaller
 * than the lowest rep), keeps the smallest. Pairs with a single best audio rep.
 * `height <= 0` leaves the full adaptive manifest untouched.
 */
function limitToHeight(videoFormats: VideoStream[], height: number): VideoStream[] {
  if (height <= 0 || videoFormats.length <= 1) return videoFormats
  const atOrBelow = videoFormats.filter(f => heightOf(f) <= height)
  const pool = atOrBelow.length ? atOrBelow : videoFormats
  // videoFormats are sorted ascending by bitrate; take the best of the pool.
  const best = pool.reduce((a, b) => (heightOf(b) >= heightOf(a) ? b : a))
  return [best]
}

function usable(f: VideoStream): boolean {
  return Boolean(f.url && f.init != null && f.index != null && f.clen && f.clen !== '-1')
}

/**
 * The backend merges adaptiveFormats from several player clients, so the same
 * itag shows up many times. Keep one per itag (the highest-bitrate copy) — a
 * DASH manifest must have unique Representation ids.
 */
function dedupeByItag(formats: VideoStream[]): VideoStream[] {
  const best = new Map<number, VideoStream>()
  for (const f of formats) {
    const cur = best.get(f.itag)
    if (!cur || num(f.bitrate) > num(cur.bitrate)) best.set(f.itag, f)
  }
  return Array.from(best.values())
}

/**
 * For multi-language videos YouTube returns several audio tracks (original +
 * dubs). Keep only the default/original track so playback isn't dubbed into
 * another language. Falls back to all audio when no track metadata is present.
 */
function defaultAudioOnly(formats: VideoStream[]): VideoStream[] {
  const withTrack = formats.filter(f => f.audioTrack)
  if (!withTrack.length) return formats
  const isDefault = formats.filter(f => f.audioTrack?.audioIsDefault)
  return isDefault.length ? isDefault : formats
}

/** Prefer the most browser-compatible codecs (H.264 + AAC), else fall back. */
function pick(formats: VideoStream[], kind: 'video' | 'audio'): VideoStream[] {
  let all = dedupeByItag(formats.filter(f => f.type.startsWith(`${kind}/`) && usable(f)))
  if (kind === 'audio') all = defaultAudioOnly(all)
  const preferred = kind === 'video' ? 'avc1' : 'mp4a'
  const compatible = all.filter(f => f.type.includes(preferred))
  return (compatible.length ? compatible : all).sort((a, b) => num(a.bitrate) - num(b.bitrate))
}

function videoRepresentation(f: VideoStream): string {
  const [w, h] = (f.size ?? '0x0').split('x')
  return [
    `<Representation id="${f.itag}" codecs="${codecsOf(f.type)}" bandwidth="${num(f.bitrate)}"`,
    ` width="${num(w)}" height="${num(h)}"${f.fps ? ` frameRate="${f.fps}"` : ''}>`,
    `<BaseURL>${xmlEscape(f.url)}</BaseURL>`,
    `<SegmentBase indexRange="${f.index}"><Initialization range="${f.init}"/></SegmentBase>`,
    `</Representation>`,
  ].join('')
}

function audioRepresentation(f: VideoStream): string {
  return [
    `<Representation id="${f.itag}" codecs="${codecsOf(f.type)}" bandwidth="${num(f.bitrate)}"`,
    ` audioSamplingRate="${f.audioSampleRate ?? 44100}">`,
    `<AudioChannelConfiguration schemeIdUri="urn:mpeg:dash:23003:3:audio_channel_configuration:2011" value="${f.audioChannels ?? 2}"/>`,
    `<BaseURL>${xmlEscape(f.url)}</BaseURL>`,
    `<SegmentBase indexRange="${f.index}"><Initialization range="${f.init}"/></SegmentBase>`,
    `</Representation>`,
  ].join('')
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ videoId: string }> }) {
  const { videoId } = await params
  // Optional single-quality manifest: `?height=720` emits just that video rep so
  // media_kit/libmpv starts fast instead of stalling on the 1080p default.
  const height = num(req.nextUrl.searchParams.get('height') ?? undefined)

  let video
  try {
    video = await getVideo(videoId, DASH_TTL, await resolveProviderConfig())
  } catch {
    return new NextResponse('Video not found', { status: 404 })
  }

  const formats = video.adaptiveFormats ?? []
  const videoFormats = limitToHeight(pick(formats, 'video'), height)
  // A single video rep only needs one audio rep — pick the best (highest bitrate,
  // last after the ascending sort) so the manifest stays minimal for fast start.
  const allAudio = pick(formats, 'audio')
  const audioFormats =
    height > 0 && allAudio.length ? [allAudio[allAudio.length - 1]] : allAudio

  const duration = video.lengthSeconds || 0

  if (!videoFormats.length || !audioFormats.length) {
    // No DASH pair — the source only exposed a muxed HLS ladder (+ a 360p
    // progressive). The app's `format=json` callers already treat an empty
    // `audio` as "video is muxed", so hand them the HLS master (via the /api/hls
    // proxy) or the progressive file instead of failing playback outright.
    if (req.nextUrl.searchParams.get('format') === 'json') {
      const muxed = video.hlsUrl
        ? `/api/hls?url=${encodeURIComponent(video.hlsUrl)}`
        : video.formatStreams?.find(s => s.url)?.url
      if (muxed) {
        return NextResponse.json(
          { video: muxed, audio: '', height: 0, duration },
          { headers: { 'cache-control': 'private, max-age=300' } },
        )
      }
    }
    return new NextResponse('No DASH-compatible formats', { status: 422 })
  }

  // `?format=json` returns the raw (proxied) video + audio mp4 URLs instead of a
  // DASH manifest. The client plays the video mp4 directly through libmpv's MOV
  // demuxer (which DOES byte-range seek via the sidx) and attaches the audio as
  // an external track. ffmpeg's DASH demuxer can't seek SegmentBase reps — it
  // reads linearly — so the manifest path made resume/scrubbing take ~a minute.
  if (req.nextUrl.searchParams.get('format') === 'json') {
    return NextResponse.json(
      {
        video: videoFormats[0].url,
        audio: audioFormats[0].url,
        height: heightOf(videoFormats[0]),
        duration,
      },
      { headers: { 'cache-control': 'private, max-age=300' } },
    )
  }
  const videoMime = mimeOf(videoFormats[0].type)
  const audioMime = mimeOf(audioFormats[0].type)

  const mpd = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<MPD xmlns="urn:mpeg:dash:schema:mpd:2011" profiles="urn:mpeg:dash:profile:isoff-on-demand:2011"`,
    ` type="static" minBufferTime="PT1.5S" mediaPresentationDuration="PT${duration}S">`,
    `<Period>`,
    `<AdaptationSet mimeType="${videoMime}" segmentAlignment="true" subsegmentAlignment="true" startWithSAP="1">`,
    videoFormats.map(videoRepresentation).join(''),
    `</AdaptationSet>`,
    `<AdaptationSet mimeType="${audioMime}" segmentAlignment="true" subsegmentAlignment="true" startWithSAP="1" lang="en">`,
    audioFormats.map(audioRepresentation).join(''),
    `</AdaptationSet>`,
    `</Period>`,
    `</MPD>`,
  ].join('')

  return new NextResponse(mpd, {
    status: 200,
    headers: {
      'content-type': 'application/dash+xml',
      'cache-control': 'private, max-age=300',
    },
  })
}
