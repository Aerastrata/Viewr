/**
 * Recursive HLS proxy for live streams.
 *
 * The backend's `hlsUrl` is a master playlist whose child playlists point straight
 * at `https://www.youtube.com/...` and whose segments live on googlevideo.com —
 * both unreachable from the browser (CORS / IP-signed). This route fetches any
 * such URL server-side and, when the response is a playlist, rewrites every
 * nested URL to point back at itself so playlists and segments all flow through
 * the same origin. Non-playlist responses (the actual media segments) are
 * streamed straight through.
 */
import { type NextRequest, NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

function isAllowedHost(hostname: string): boolean {
  return (
    // Piped: synth-HLS master/child playlists live on the backend; segments are
    // rewritten to the stream proxy.
    hostname === 'piped-backend' ||
    hostname === 'piped-proxy' ||
    hostname === 'youtube.com' ||
    hostname.endsWith('.youtube.com') ||
    hostname.endsWith('.googlevideo.com')
  )
}

function selfUrl(absolute: string): string {
  return `/api/hls?url=${encodeURIComponent(absolute)}`
}

function rewritePlaylist(text: string, base: string): string {
  return text
    .split('\n')
    .map(line => {
      const trimmed = line.trim()
      if (!trimmed) return line

      // URI="..." attributes (EXT-X-MEDIA, EXT-X-KEY, EXT-X-MAP, etc.)
      if (trimmed.startsWith('#')) {
        return line.replace(/URI="([^"]+)"/g, (_m, uri) => {
          try {
            return `URI="${selfUrl(new URL(uri, base).toString())}"`
          } catch {
            return _m
          }
        })
      }

      // Bare URI line (a variant playlist or a media segment)
      try {
        return selfUrl(new URL(trimmed, base).toString())
      } catch {
        return line
      }
    })
    .join('\n')
}

export async function GET(req: NextRequest) {
  const target = req.nextUrl.searchParams.get('url')
  if (!target) return new NextResponse('Missing url', { status: 400 })

  let parsed: URL
  try {
    parsed = new URL(target)
  } catch {
    return new NextResponse('Bad url', { status: 400 })
  }
  if (!isAllowedHost(parsed.hostname)) {
    return new NextResponse('Host not allowed', { status: 403 })
  }

  const reqHeaders = new Headers()
  const range = req.headers.get('range')
  if (range) reqHeaders.set('range', range)

  const upstream = await fetch(target, { headers: reqHeaders })
  if (!upstream.ok && upstream.status !== 206) {
    return new NextResponse('Upstream error', { status: upstream.status || 502 })
  }

  const contentType = upstream.headers.get('content-type') ?? ''
  const isPlaylist =
    contentType.includes('mpegurl') || target.includes('.m3u8') || target.includes('/index.m3u8')

  if (isPlaylist) {
    // Read as BYTES, not text: YouTube's HLS *segment* URLs also contain
    // `/playlist/index.m3u8/` in their path, so they land here too. Decoding a
    // binary .ts as UTF-8 replaced every invalid byte with U+FFFD and served
    // corrupt video. Only decode when the body really is a playlist.
    const bytes = new Uint8Array(await upstream.arrayBuffer())
    const head = new TextDecoder().decode(bytes.subarray(0, 7))
    if (head === '#EXTM3U') {
      return new NextResponse(rewritePlaylist(new TextDecoder().decode(bytes), target), {
        status: 200,
        headers: { 'content-type': 'application/vnd.apple.mpegurl' },
      })
    }
    return new NextResponse(bytes, {
      status: upstream.status,
      headers: {
        'content-type': contentType || 'application/octet-stream',
        'content-length': String(bytes.byteLength),
      },
    })
  }

  // Media segment — stream through, preserving range metadata
  const resHeaders = new Headers()
  for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges']) {
    const val = upstream.headers.get(h)
    if (val) resHeaders.set(h, val)
  }
  if (!resHeaders.has('accept-ranges')) resHeaders.set('accept-ranges', 'bytes')

  return new NextResponse(upstream.body, { status: upstream.status, headers: resHeaders })
}
