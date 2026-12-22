import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/pg'
import { getServerProfileId } from '@/lib/profile-server'

export const dynamic = 'force-dynamic'

// Per-profile user preferences (the Settings page). Profile is resolved the same
// way every other route does it — cookie for web, bearer token for the app — so
// both clients read and write the same blob and a change follows the profile
// everywhere. Returns the raw settings object ({} until anything is saved).
export async function GET() {
  const profileId = await getServerProfileId()
  const rows = await query<{ settings: Record<string, unknown> }>(
    'SELECT settings FROM profile_settings WHERE profile_id = $1',
    [profileId],
  )
  return NextResponse.json(rows[0]?.settings ?? {})
}

// PUT /api/settings — replace this profile's settings blob with the body. Callers
// send the WHOLE object (the app merges its subset into the existing blob before
// sending) so web-only keys are never dropped by an app write.
export async function PUT(req: NextRequest) {
  const profileId = await getServerProfileId()
  const body = await req.json().catch(() => null)
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return NextResponse.json({ error: 'invalid settings' }, { status: 400 })
  }
  await query(
    `INSERT INTO profile_settings (profile_id, settings, updated_at)
     VALUES ($1, $2, NOW())
     ON CONFLICT (profile_id)
       DO UPDATE SET settings = EXCLUDED.settings, updated_at = NOW()`,
    [profileId, JSON.stringify(body)],
  )
  return NextResponse.json({ ok: true })
}
