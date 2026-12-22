import { NextRequest, NextResponse } from 'next/server'
import type { ProviderKind } from '@/lib/providers/types'

export const dynamic = 'force-dynamic'

// Per-kind health probe path.
const PROBE: Record<ProviderKind, string> = {
  piped: '/config',
  ytdlp: '/health',
  invidious: '/api/v1/stats',
}

// POST /api/providers/test { kind, url } — live connection test for the provider
// picker. Runs server-side (so it can reach both internal and public instances),
// returns latency + a version string when the backend exposes one. Never throws;
// a failure is reported inline so the UI can show it without a dead-end.
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as { kind?: ProviderKind; url?: string } | null
  const url = body?.url?.trim()
  const kind = body?.kind ?? 'piped'
  if (!url) return NextResponse.json({ ok: false, error: 'url is required' }, { status: 400 })

  const probe = PROBE[kind] ?? '/'
  const target = `${url.replace(/\/+$/, '')}${probe}`
  const started = Date.now()
  try {
    const res = await fetch(target, { signal: AbortSignal.timeout(8000) })
    const latencyMs = Date.now() - started
    if (!res.ok) return NextResponse.json({ ok: false, latencyMs, error: `HTTP ${res.status}` })
    let version: string | undefined
    try {
      const j = (await res.json()) as Record<string, unknown>
      version = (j.version ?? j.ytdlp ?? (j.software as { version?: string })?.version) as string | undefined
    } catch {
      // non-JSON health body is fine
    }
    return NextResponse.json({ ok: true, latencyMs, version })
  } catch (e) {
    return NextResponse.json({ ok: false, latencyMs: Date.now() - started, error: (e as Error).message })
  }
}
