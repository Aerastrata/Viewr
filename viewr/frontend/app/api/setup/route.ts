/**
 * First-run setup: validate and persist the Piped instance URL.
 *
 * POST { url } — normalizes the URL, confirms the instance answers the
 * Piped API, then stores it in app_config so every server-side fetch
 * targets it. Rejects with a clear message when the instance is unreachable.
 */
import { NextRequest, NextResponse } from 'next/server'
import { setPipedUrl, isConfigured } from '@/lib/app-config'

export const dynamic = 'force-dynamic'

function normalize(raw: string): string | null {
  let url = raw.trim()
  if (!url) return null
  if (!/^https?:\/\//i.test(url)) url = `http://${url}`
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
    return `${parsed.protocol}//${parsed.host}`
  } catch {
    return null
  }
}

async function reachable(base: string): Promise<boolean> {
  // Hit a lightweight, always-present Piped endpoint with a short timeout.
  for (const path of ['/config', '/trending?region=US']) {
    try {
      const res = await fetch(`${base}${path}`, {
        signal: AbortSignal.timeout(8000),
        cache: 'no-store',
      })
      if (res.ok) return true
    } catch {
      // try the next probe path
    }
  }
  return false
}

export async function POST(req: NextRequest) {
  // Setup is a one-time bootstrap; refuse to silently overwrite a configured
  // instance through this unauthenticated route.
  if (await isConfigured()) {
    return NextResponse.json({ error: 'already configured' }, { status: 409 })
  }

  const { url } = await req.json().catch(() => ({ url: '' }))
  const base = normalize(typeof url === 'string' ? url : '')
  if (!base) {
    return NextResponse.json({ error: 'invalid url' }, { status: 400 })
  }

  if (!(await reachable(base))) {
    return NextResponse.json({ error: 'unreachable' }, { status: 502 })
  }

  await setPipedUrl(base)
  return NextResponse.json({ ok: true, url: base })
}
