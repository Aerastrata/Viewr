/**
 * Postgres pool for Next.js server-side use (API routes + server components).
 * Uses a global singleton so the pool survives hot-reloads in development.
 *
 * The watch_history table is owned by the FastAPI backend.
 * profiles, watch_later, liked_videos and feedback are owned by this frontend.
 */
import { Pool, type QueryResultRow } from 'pg'
import { DEFAULT_PROFILE as _DEFAULT_PROFILE } from './profile-constants'

export const DEFAULT_PROFILE = _DEFAULT_PROFILE

declare global {
  // eslint-disable-next-line no-var
  var _pgPool: Pool | undefined
  var _pgTablesReady: boolean | undefined
}

function getPool(): Pool {
  if (!global._pgPool) {
    global._pgPool = new Pool({ connectionString: process.env.POSTGRES_URL })
  }
  return global._pgPool
}

async function ensureTables(): Promise<void> {
  if (global._pgTablesReady) return
  await getPool().query(`
    -- Instance-level key/value settings (not profile-scoped). Holds the
    -- configured Piped instance URL set during first-run setup.
    CREATE TABLE IF NOT EXISTS app_config (
      key        TEXT PRIMARY KEY,
      value      TEXT NOT NULL,
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS profiles (
      id            TEXT PRIMARY KEY,
      name          TEXT NOT NULL,
      color         TEXT NOT NULL DEFAULT '#3ea6ff',
      accent        TEXT NOT NULL DEFAULT '#3ea6ff',
      avatar        TEXT,
      email         TEXT,
      password_hash TEXT,
      created_at    TIMESTAMPTZ DEFAULT NOW()
    );
    INSERT INTO profiles (id, name) VALUES ('${DEFAULT_PROFILE}', 'Me')
      ON CONFLICT (id) DO NOTHING;
    -- Columns added after the initial profiles table shipped.
    ALTER TABLE profiles ADD COLUMN IF NOT EXISTS accent        TEXT NOT NULL DEFAULT '#3ea6ff';
    ALTER TABLE profiles ADD COLUMN IF NOT EXISTS avatar        TEXT;
    ALTER TABLE profiles ADD COLUMN IF NOT EXISTS email         TEXT;
    ALTER TABLE profiles ADD COLUMN IF NOT EXISTS password_hash TEXT;
    -- Timestamp of the last time this profile opened the notification bell. Any
    -- subscribed-channel video published after this is "unseen" (drives the blue dot).
    ALTER TABLE profiles ADD COLUMN IF NOT EXISTS notifications_seen_at TIMESTAMPTZ;
    -- Email is the login identifier, so it must be unique (case-insensitive).
    CREATE UNIQUE INDEX IF NOT EXISTS profiles_email_unique ON profiles (lower(email)) WHERE email IS NOT NULL;

    -- Per-profile user preferences (the Settings page), stored as one JSON blob
    -- so both the web and the native app read/write the same source and a change
    -- on either follows the profile everywhere. Web-only keys are preserved even
    -- when the app (which renders a subset) writes back the whole object.
    CREATE TABLE IF NOT EXISTS profile_settings (
      profile_id TEXT PRIMARY KEY,
      settings   JSONB NOT NULL DEFAULT '{}'::jsonb,
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS watch_later (
      id           SERIAL PRIMARY KEY,
      profile_id   TEXT NOT NULL DEFAULT '${DEFAULT_PROFILE}',
      video_id     TEXT NOT NULL,
      title        TEXT,
      author       TEXT,
      length_seconds INT,
      added_at     TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS liked_videos (
      id           SERIAL PRIMARY KEY,
      profile_id   TEXT NOT NULL DEFAULT '${DEFAULT_PROFILE}',
      video_id     TEXT NOT NULL,
      title        TEXT,
      author       TEXT,
      length_seconds INT,
      liked_at     TIMESTAMPTZ DEFAULT NOW()
    );

    -- Migrate older single-profile tables: add the column, drop the global
    -- per-video UNIQUE, and re-scope uniqueness to (profile_id, video_id) so
    -- different profiles can independently like/save the same video.
    ALTER TABLE watch_later ADD COLUMN IF NOT EXISTS profile_id TEXT NOT NULL DEFAULT '${DEFAULT_PROFILE}';
    ALTER TABLE liked_videos ADD COLUMN IF NOT EXISTS profile_id TEXT NOT NULL DEFAULT '${DEFAULT_PROFILE}';
    ALTER TABLE watch_later  DROP CONSTRAINT IF EXISTS watch_later_video_id_key;
    ALTER TABLE liked_videos DROP CONSTRAINT IF EXISTS liked_videos_video_id_key;
    CREATE UNIQUE INDEX IF NOT EXISTS wl_profile_video    ON watch_later  (profile_id, video_id);
    CREATE UNIQUE INDEX IF NOT EXISTS liked_profile_video ON liked_videos (profile_id, video_id);

    -- Subscriptions are local (no upstream account login), so we store the
    -- subscribed channels per profile and pull their latest videos from the
    -- anonymous backend API at render time.
    CREATE TABLE IF NOT EXISTS subscriptions (
      id            SERIAL PRIMARY KEY,
      profile_id    TEXT NOT NULL DEFAULT '${DEFAULT_PROFILE}',
      channel_id    TEXT NOT NULL,
      author        TEXT,
      avatar        TEXT,
      subscribed_at TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS sub_profile_channel ON subscriptions (profile_id, channel_id);
    -- Per-subscription notification preference: 'all' | 'personalized' | 'none'.
    -- Matches YouTube's bell dropdown; 'none' channels are excluded from the bell feed.
    ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS notify_level TEXT NOT NULL DEFAULT 'all';

    -- User-created playlists (profile-scoped). Visibility is 'private' | 'public'.
    CREATE TABLE IF NOT EXISTS playlists (
      id          SERIAL PRIMARY KEY,
      profile_id  TEXT NOT NULL DEFAULT '${DEFAULT_PROFILE}',
      title       TEXT NOT NULL,
      description TEXT,
      visibility  TEXT NOT NULL DEFAULT 'private',
      created_at  TIMESTAMPTZ DEFAULT NOW(),
      updated_at  TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS playlist_items (
      id             SERIAL PRIMARY KEY,
      playlist_id    INT NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
      video_id       TEXT NOT NULL,
      title          TEXT,
      author         TEXT,
      length_seconds INT,
      added_at       TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS pl_item_unique ON playlist_items (playlist_id, video_id);

    -- Per-profile playback position so a video resumes where it was left off.
    -- One row per (profile, video); upserted as the video plays.
    CREATE TABLE IF NOT EXISTS playback_progress (
      id          SERIAL PRIMARY KEY,
      profile_id  TEXT NOT NULL DEFAULT '${DEFAULT_PROFILE}',
      video_id    TEXT NOT NULL,
      position    DOUBLE PRECISION NOT NULL DEFAULT 0,
      duration    DOUBLE PRECISION,
      updated_at  TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS pp_profile_video ON playback_progress (profile_id, video_id);

    -- Negative feedback from the card "..." menu. Read by the rec engine to hide
    -- rejected videos and (auto-)mute channels. kind: 'not_interested' | 'block_channel'.
    CREATE TABLE IF NOT EXISTS feedback (
      id          SERIAL PRIMARY KEY,
      profile_id  TEXT NOT NULL DEFAULT '${DEFAULT_PROFILE}',
      video_id    TEXT,
      channel     TEXT,
      kind        TEXT NOT NULL,
      created_at  TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS fb_profile_created ON feedback (profile_id, created_at DESC);

    -- Opaque bearer tokens for native/thin-client apps that can't use cookies.
    -- A token maps to a profile; the web frontend keeps using the cookie. The
    -- central getServerProfileId() helper resolves a token here when an auth
    -- header is present, which transparently enables every API route for apps.
    CREATE TABLE IF NOT EXISTS sessions (
      token        TEXT PRIMARY KEY,
      profile_id   TEXT NOT NULL,
      created_at   TIMESTAMPTZ DEFAULT NOW(),
      last_used_at TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS sessions_profile ON sessions (profile_id);
  `)

  // Auto-migrate instances that predate the setup flow: if a PIPED_API_URL was
  // baked into the environment and no setup value has been saved yet, seed it so
  // the existing deployment keeps working and never lands on the setup screen.
  // Fresh deployments ship without this env var, so setup is required instead.
  if (process.env.PIPED_API_URL) {
    await getPool().query(
      `INSERT INTO app_config (key, value) VALUES ('piped_url', $1)
         ON CONFLICT (key) DO NOTHING`,
      [process.env.PIPED_API_URL],
    )
  }

  global._pgTablesReady = true
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  sql: string,
  params?: unknown[],
): Promise<T[]> {
  await ensureTables()
  const { rows } = await getPool().query<T>(sql, params)
  return rows
}
