import os
import asyncpg

_pool: asyncpg.Pool | None = None


async def get_pool() -> asyncpg.Pool:
    global _pool
    if _pool is None:
        _pool = await asyncpg.create_pool(os.environ["POSTGRES_URL"])
    return _pool


async def init_schema(pool: asyncpg.Pool) -> None:
    await pool.execute("""
        CREATE TABLE IF NOT EXISTS watch_history (
            id          SERIAL PRIMARY KEY,
            profile_id  TEXT NOT NULL DEFAULT 'default',
            video_id    TEXT NOT NULL,
            title       TEXT,
            description TEXT,
            channel     TEXT,
            is_short    BOOLEAN NOT NULL DEFAULT FALSE,
            watched_at  TIMESTAMPTZ DEFAULT NOW()
        );

        -- Make existing deployments profile-aware: backfills NULLs to 'default'.
        ALTER TABLE watch_history
            ADD COLUMN IF NOT EXISTS profile_id TEXT NOT NULL DEFAULT 'default';
        -- Shorts are logged for seen-exclusion but excluded from the taste model
        -- and corpus, so they don't pollute recommendations.
        ALTER TABLE watch_history
            ADD COLUMN IF NOT EXISTS is_short BOOLEAN NOT NULL DEFAULT FALSE;

        CREATE INDEX IF NOT EXISTS idx_wh_watched_at ON watch_history (watched_at DESC);
        CREATE INDEX IF NOT EXISTS idx_wh_video_id   ON watch_history (video_id);
        -- Recommendations scan one profile's recent watches, newest first.
        CREATE INDEX IF NOT EXISTS idx_wh_profile_watched
            ON watch_history (profile_id, watched_at DESC);

        -- One row per (profile, video): re-watches update the existing row's
        -- timestamp instead of stacking duplicates that inflate watch counts and
        -- skew the taste model. Collapse any pre-existing duplicates (keep the
        -- most recent) before adding the constraint that enforces this going
        -- forward via the INSERT ... ON CONFLICT in /watch.
        DELETE FROM watch_history a
            USING watch_history b
            WHERE a.profile_id = b.profile_id
              AND a.video_id = b.video_id
              AND (a.watched_at < b.watched_at
                   OR (a.watched_at = b.watched_at AND a.id < b.id));
        CREATE UNIQUE INDEX IF NOT EXISTS uq_wh_profile_video
            ON watch_history (profile_id, video_id);

        -- Per-profile record of which videos have already been surfaced, used to
        -- demote repeats across pages/sessions (the in-session `exclude` param
        -- only covers the current screen).
        CREATE TABLE IF NOT EXISTS impressions (
            profile_id    TEXT NOT NULL DEFAULT 'default',
            video_id      TEXT NOT NULL,
            show_count    INTEGER NOT NULL DEFAULT 1,
            last_shown_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            PRIMARY KEY (profile_id, video_id)
        );
        CREATE INDEX IF NOT EXISTS idx_imp_profile_shown
            ON impressions (profile_id, last_shown_at DESC);

        -- Shorts get their own tracking, separate from watch_history. A Short is
        -- marked "seen" as soon as the user lands on it (even a quick scroll-past
        -- counts — that's a signal of disinterest), and this table is the dedup
        -- source for the Shorts shelf so seen clips don't resurface. It is
        -- deliberately distinct from watch_history's "watched" (>=70%) signal:
        -- seeing is not watching, and only the latter feeds taste.
        CREATE TABLE IF NOT EXISTS shorts_seen (
            profile_id TEXT NOT NULL DEFAULT 'default',
            video_id   TEXT NOT NULL,
            seen_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            PRIMARY KEY (profile_id, video_id)
        );
        CREATE INDEX IF NOT EXISTS idx_shorts_seen_profile
            ON shorts_seen (profile_id, seen_at DESC);

        -- Maps a served Short to its channel. Shorts aren't in the Qdrant corpus
        -- (which is long-form only), so after the fact there's no way to resolve a
        -- watched Short back to a channel id. We record it here at serve time (the
        -- shorts cards carry it) so the Shorts recommender can build a short-form
        -- taste signal — the channels a profile actually watches Shorts from —
        -- instead of borrowing long-form taste.
        CREATE TABLE IF NOT EXISTS shorts_catalog (
            video_id   TEXT PRIMARY KEY,
            channel_id TEXT,
            author     TEXT,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS idx_shorts_catalog_channel
            ON shorts_catalog (channel_id);
    """)
