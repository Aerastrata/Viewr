import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/pg'
import { getServerProfileId } from '@/lib/profile-server'
import { DEFAULT_KIND_ORDER, OPERATIONS, type ProviderConfig } from '@/lib/providers/types'

export const dynamic = 'force-dynamic'

// Per-profile provider configuration — the instances (service + URL pairs) and
// the per-operation ordered routing (by instance id). Stored under the
// `providers` key of the profile_settings blob. GET returns the saved config
// plus the metadata the picker needs (operations, kinds, recommended kind order).
export async function GET() {
  const profileId = await getServerProfileId()
  const rows = await query<{ settings: Record<string, unknown> }>(
    'SELECT settings FROM profile_settings WHERE profile_id = $1',
    [profileId],
  )
  const config = (rows[0]?.settings?.providers as ProviderConfig | undefined) ?? {
    instances: [],
    routing: {},
  }
  return NextResponse.json({
    config,
    operations: OPERATIONS,
    providerKinds: ['piped', 'ytdlp', 'invidious'],
    recommendedKindOrder: DEFAULT_KIND_ORDER,
  })
}

// PUT /api/providers — merge { instances, routing } into the settings blob
// without clobbering other keys.
export async function PUT(req: NextRequest) {
  const profileId = await getServerProfileId()
  const body = (await req.json().catch(() => null)) as Partial<ProviderConfig> | null
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return NextResponse.json({ error: 'invalid provider config' }, { status: 400 })
  }
  const rows = await query<{ settings: Record<string, unknown> }>(
    'SELECT settings FROM profile_settings WHERE profile_id = $1',
    [profileId],
  )
  const settings = rows[0]?.settings ?? {}
  settings.providers = {
    instances: Array.isArray(body.instances) ? body.instances : [],
    routing: body.routing ?? {},
  }
  await query(
    `INSERT INTO profile_settings (profile_id, settings, updated_at)
     VALUES ($1, $2, NOW())
     ON CONFLICT (profile_id)
       DO UPDATE SET settings = EXCLUDED.settings, updated_at = NOW()`,
    [profileId, JSON.stringify(settings)],
  )
  return NextResponse.json({ ok: true })
}
