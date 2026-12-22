/**
 * Proxies image assets (thumbnails, avatars, storyboards) to the browser.
 *
 * Piped rewrites every image URL to its stream proxy, e.g.
 *   http://piped-proxy:8080/vi/<id>/hq720.jpg?host=i.ytimg.com&...
 *   http://piped-proxy:8080/<opaque>?host=yt3.googleusercontent.com
 * The client (lib/utils.ts) strips the authority and sends the path+query as
 * `path`; we forward it to piped-proxy server-side. piped-proxy itself validates
 * the `host` query param against YouTube's CDNs, so it's not an open relay.
 */
import { type NextRequest, NextResponse } from 'next/server'

const PIPED_PROXY = process.env.PIPED_PROXY_URL ?? 'http://piped-proxy:8080'

export async function GET(req: NextRequest) {
  const path = req.nextUrl.searchParams.get('path')
  // Must be a piped-proxy path with a host param; reject anything else (SSRF).
  if (!path || !path.startsWith('/') || !path.includes('host=')) {
    return new NextResponse('Bad image path', { status: 400 })
  }

  let upstream = await fetch(`${PIPED_PROXY}${path}`)
  // mapChannelUploads upgrades channel-card thumbnails to maxresdefault, but
  // older uploads only have hqdefault; fall back to it on a miss so the upgrade
  // never yields a broken thumbnail.
  if (!upstream.ok && path.includes('/maxresdefault.jpg')) {
    upstream = await fetch(`${PIPED_PROXY}${path.replace('/maxresdefault.jpg', '/hqdefault.jpg')}`)
  }
  if (!upstream.ok || !upstream.body) {
    return new NextResponse('Upstream image error', { status: upstream.status || 502 })
  }

  const headers = new Headers()
  const ct = upstream.headers.get('content-type')
  if (ct) headers.set('content-type', ct)
  headers.set('cache-control', 'public, max-age=86400, stale-while-revalidate=604800')

  return new NextResponse(upstream.body, { status: 200, headers })
}
