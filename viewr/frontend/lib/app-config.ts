/**
 * Instance-level configuration, stored in the app_config table.
 *
 * The Piped instance URL is set once during first-run setup rather than baked
 * into the environment, so a published deployment can point Viewr at any
 * separately-run (and separately-updated) Piped backend from a field in the UI.
 */
import { query } from './pg'

/** The configured Piped base URL (no trailing slash), or null if unset. The
 * server-side data path resolves the URL itself (see lib/piped.ts); here we only
 * need the value to drive the first-run "is this deployment configured?" gate. */
async function readPipedUrl(): Promise<string | null> {
  const rows = await query<{ value: string }>(
    `SELECT value FROM app_config WHERE key = 'piped_url'`,
  )
  return rows[0]?.value ?? null
}

/** The configured Piped base URL (no trailing slash), or null if unset. Exposed
 * for the instance-settings screen so it can show/edit the saved value. */
export async function getConfiguredPipedUrl(): Promise<string | null> {
  return readPipedUrl()
}

/** Persist the Piped base URL chosen during setup. */
export async function setPipedUrl(url: string): Promise<void> {
  const normalized = url.trim().replace(/\/+$/, '')
  await query(
    `INSERT INTO app_config (key, value, updated_at) VALUES ('piped_url', $1, NOW())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
    [normalized],
  )
}

/** True once a Piped instance has been configured for this deployment. */
export async function isConfigured(): Promise<boolean> {
  return (await readPipedUrl()) !== null
}

/** True once at least one account exists (drives login's default mode). */
export async function hasAnyAccount(): Promise<boolean> {
  const rows = await query<{ exists: boolean }>(
    `SELECT EXISTS (SELECT 1 FROM profiles WHERE password_hash IS NOT NULL) AS exists`,
  )
  return rows[0]?.exists ?? false
}
