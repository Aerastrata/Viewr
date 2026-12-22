/**
 * Instance settings, surfaced in the Settings screen.
 *
 * GET  → the currently-configured Piped instance URL.
 * PUT  → validate + persist a new Piped instance URL (re-uses the first-run
 *        normalize/reachability checks so a bad address can't be saved).
 *
 * Note: the live data path still resolves its base URL from getPipedUrl()
 * (lib/piped.ts) for now — this writes the canonical app_config value that
 * path is slated to read from. Scaffold to build on.
 */
import { NextRequest, NextResponse } from 'next/server'
import { getConfiguredPipedUrl, setPipedUrl } from '@/lib/app-config'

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
  for (const path of ['/config', '/trending?region=US']) {
    try {
      const res = await fetch(`${base}${path}`, { signal: AbortSignal.timeout(8000), cache: 'no-store' })
      if (res.ok) return true
    } catch {
      // try the next probe path
    }
  }
  return false
}

export async function GET() {
  return NextResponse.json({ pipedUrl: await getConfiguredPipedUrl() })
}

export async function PUT(req: NextRequest) {
  const { pipedUrl } = await req.json().catch(() => ({ pipedUrl: '' }))
  const base = normalize(typeof pipedUrl === 'string' ? pipedUrl : '')
  if (!base) return NextResponse.json({ error: 'invalid url' }, { status: 400 })
  if (!(await reachable(base))) return NextResponse.json({ error: 'unreachable' }, { status: 502 })
  await setPipedUrl(base)
  return NextResponse.json({ ok: true, pipedUrl: base })
}
