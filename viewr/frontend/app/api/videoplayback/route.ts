/**
 * Proxies video stream requests through Piped's stream proxy (piped-proxy).
 * Piped rewrites googlevideo URLs to piped-proxy/videoplayback?...&host=... ;
 * server-api.ts rewrites those to this route. We forward every query param
 * (including the `host` param piped-proxy needs) unchanged, plus the Range
 * header so seeking works.
 */
import { type NextRequest, NextResponse } from 'next/server'

const PIPED_PROXY = process.env.PIPED_PROXY_URL ?? 'http://piped-proxy:8080'

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams

  const target = new URL(`${PIPED_PROXY}/videoplayback`)
  params.forEach((v, k) => target.searchParams.set(k, v))

  const reqHeaders = new Headers()
  const range = request.headers.get('range')
  if (range) reqHeaders.set('range', range)

  // piped-proxy/googlevideo intermittently stalls when several Shorts pull at
  // once — the connection hangs until the client's socket times out and the
  // stream dies. Cap how long we'll wait for response headers and retry once on a
  // timeout or 5xx. Range requests are idempotent, so a retry re-fetches the same
  // bytes safely. Once headers arrive we stream the body through untouched.
  async function open(): Promise<Response> {
    let lastErr: unknown
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(target.toString(), {
          headers: reqHeaders,
          signal: AbortSignal.timeout(15_000),
          // @ts-expect-error — Node.js fetch supports duplex for streaming
          duplex: 'half',
        })
        if (res.status >= 500 && attempt === 0) continue
        return res
      } catch (e) {
        lastErr = e
      }
    }
    throw lastErr
  }

  let upstream: Response
  try {
    upstream = await open()
  } catch {
    return new NextResponse('Upstream unavailable', { status: 502 })
  }

  const resHeaders = new Headers()
  const copy = ['content-type', 'content-length', 'content-range', 'accept-ranges']
  copy.forEach(h => {
    const val = upstream.headers.get(h)
    if (val) resHeaders.set(h, val)
  })
  if (!resHeaders.has('accept-ranges')) resHeaders.set('accept-ranges', 'bytes')

  return new NextResponse(upstream.body, {
    status: upstream.status,
    headers: resHeaders,
  })
}
