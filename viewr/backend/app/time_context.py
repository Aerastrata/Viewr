"""Time-of-day context for the taste seed.

People watch different things at different times — long-form in the evening,
quick clips at lunch. Rather than persist a separate taste vector per time slot
(the engine rebuilds taste from history on every request anyway), we simply bias
which recent watches seed the interest clustering: watches from the *current*
part of the day/week come first, then the rest of the recency window fills in.

The bucket is coarse on purpose — weekday/weekend split crossed with four parts
of the day — so each slot still accumulates enough history to be meaningful.
"""
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

from . import config


def _zone() -> ZoneInfo | None:
    name = config.TIME_CONTEXT_TZ
    if name:
        try:
            return ZoneInfo(name)
        except Exception:
            pass  # bad name -> fall back to system local
    return None


def now_local() -> datetime:
    zone = _zone()
    return datetime.now(zone) if zone else datetime.now().astimezone()


def _to_local(dt: datetime) -> datetime:
    # Treat naive timestamps as UTC (asyncpg yields tz-aware UTC for TIMESTAMPTZ).
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    zone = _zone()
    return dt.astimezone(zone) if zone else dt.astimezone()


def _part_of_day(hour: int) -> str:
    if 6 <= hour < 12:
        return "morning"
    if 12 <= hour < 18:
        return "afternoon"
    if 18 <= hour < 24:
        return "evening"
    return "night"


def bucket(dt: datetime) -> str:
    day = "weekend" if dt.weekday() >= 5 else "weekday"
    return f"{day}_{_part_of_day(dt.hour)}"


def select_seed_rows(rows: list, size: int, now: datetime | None = None) -> list:
    """Pick the seed watches, current-time-bucket first then recency.

    `rows` are recent watches (newest first), each indexable by "video_id" and
    "watched_at". Returns at most `size` rows, de-duplicated. With no same-bucket
    history this degrades to plain recency — identical to the pre-Phase-2 seed.
    """
    if not rows:
        return []
    now = now or now_local()
    current = bucket(now)

    same_bucket = [r for r in rows if bucket(_to_local(r["watched_at"])) == current]
    # Same-bucket watches lead; the full recency list backfills behind them.
    ordered = same_bucket + list(rows)

    seed: list = []
    seen: set[str] = set()
    for r in ordered:
        vid = r["video_id"]
        if vid in seen:
            continue
        seen.add(vid)
        seed.append(r)
        if len(seed) >= size:
            break
    return seed
