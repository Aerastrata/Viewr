/**
 * Per-profile provider config resolution. The config lives in the same
 * `profile_settings` blob as every other user preference (under the `providers`
 * key), so it follows the profile across web + app. Missing/omitted fields fall
 * back to DEFAULT_ROUTING / env instance URLs inside the router.
 */
import { query } from '../pg'
import { getServerProfileId } from '../profile-server'
import type { ProviderConfig } from './types'

const EMPTY: ProviderConfig = { instances: [], routing: {} }

/** Read the current profile's provider config. Never throws — falls back to the
 * empty config (→ bundled fallback) on any error so a bad/absent config can't
 * break a render. */
export async function resolveProviderConfig(): Promise<ProviderConfig> {
  try {
    const profileId = await getServerProfileId()
    const rows = await query<{ settings: Record<string, unknown> }>(
      'SELECT settings FROM profile_settings WHERE profile_id = $1',
      [profileId],
    )
    const providers = rows[0]?.settings?.providers as Partial<ProviderConfig> | undefined
    if (!providers || typeof providers !== 'object') return EMPTY
    return {
      instances: Array.isArray(providers.instances) ? providers.instances : [],
      routing: providers.routing ?? {},
    }
  } catch {
    return EMPTY
  }
}
