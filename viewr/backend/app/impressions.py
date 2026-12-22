"""Cross-session impression tracking.

Records which videos a profile has already been shown so the re-ranker can demote
repeats on later pages and on subsequent days. The penalty itself lives in
`ranking.py` (a pure function of the attached impression); this module only owns
the database reads/writes.
"""
from . import config


async def fetch_impressions(pool, profile_id: str, video_ids: list[str]) -> dict[str, dict]:
    """Return {video_id: {"show_count", "last_shown"}} for the given candidates.

    `last_shown` is unix seconds so the pure penalty function stays tz-agnostic.
    """
    if not video_ids:
        return {}
    rows = await pool.fetch(
        """
        SELECT video_id, show_count, last_shown_at
        FROM impressions
        WHERE profile_id = $1 AND video_id = ANY($2::text[])
        """,
        profile_id,
        video_ids,
    )
    return {
        r["video_id"]: {
            "show_count": r["show_count"],
            "last_shown": r["last_shown_at"].timestamp(),
        }
        for r in rows
    }


async def record_impressions(pool, profile_id: str, video_ids: list[str]) -> None:
    """Upsert one impression per shown video, then prune this profile's stale
    rows so the table stays bounded (old rows already carry ~no penalty)."""
    if not video_ids:
        return
    await pool.executemany(
        """
        INSERT INTO impressions (profile_id, video_id)
        VALUES ($1, $2)
        ON CONFLICT (profile_id, video_id)
        DO UPDATE SET show_count    = impressions.show_count + 1,
                      last_shown_at = NOW()
        """,
        [(profile_id, vid) for vid in video_ids],
    )
    await pool.execute(
        """
        DELETE FROM impressions
        WHERE profile_id = $1
          AND last_shown_at < NOW() - ($2 || ' days')::interval
        """,
        profile_id,
        str(config.IMPRESSION_TTL_DAYS),
    )
