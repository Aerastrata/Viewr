"""Read side of explicit negative feedback.

The `feedback` table is written by the frontend (a "..." menu on each card) and
consumed here to shape retrieval. Two signals are supported:

  * not_interested  — hide this specific video; enough of them on one channel
                      within a rolling window auto-mutes the channel.
  * block_channel   — hide everything from this channel.

Reads are defensive: if the table doesn't exist yet (frontend hasn't run), we
return empty exclusions rather than breaking the feed.
"""
from . import config


async def feedback_excludes(pool, profile_id: str) -> tuple[list[str], list[str]]:
    """Return (exclude_video_ids, exclude_channels) for this profile."""
    try:
        rows = await pool.fetch(
            """
            SELECT video_id, channel, kind, created_at
            FROM feedback
            WHERE profile_id = $1
            """,
            profile_id,
        )
    except Exception:
        return ([], [])

    exclude_videos: list[str] = []
    exclude_channels: set[str] = set()
    # Count recent "not interested" hits per channel for auto-mute escalation.
    recent_not_interested: dict[str, int] = {}
    window = _window_start()

    for r in rows:
        kind = r["kind"]
        channel = r["channel"]
        if kind == "block_channel":
            if channel:
                exclude_channels.add(channel)
        elif kind == "not_interested":
            if r["video_id"]:
                exclude_videos.append(r["video_id"])
            if channel and r["created_at"] and r["created_at"] >= window:
                recent_not_interested[channel] = recent_not_interested.get(channel, 0) + 1

    for channel, count in recent_not_interested.items():
        if count >= config.FEEDBACK_CHANNEL_MUTE_THRESHOLD:
            exclude_channels.add(channel)

    return (exclude_videos, list(exclude_channels))


def _window_start():
    from datetime import datetime, timedelta, timezone

    return datetime.now(timezone.utc) - timedelta(days=config.FEEDBACK_CHANNEL_MUTE_DAYS)
