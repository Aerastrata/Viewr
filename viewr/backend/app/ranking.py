"""Post-retrieval re-ranking.

Nearest-neighbour search returns candidates ordered purely by embedding
similarity. This layer re-scores them with lightweight, metadata-driven signals
(currently freshness) and then enforces per-page diversity caps so a single
channel or interest cluster can't dominate one response. It is a pure function
over already-fetched candidates — cheap, deterministic, and easy to test — and
is bypassed entirely when ranking is disabled.

A candidate is a dict: {video_id, channel, score, cluster, published?, tags?}.
"""
import math
import time

from . import config


def _freshness(published, now: float) -> float:
    """Map an upload time (unix seconds) to a [0, 1] freshness score.

    Unknown timestamps return 0.5 (neutral) so a missing field neither boosts
    nor buries a candidate relative to the blend — important while most of the
    candidate pool is still awaiting metadata enrichment.
    """
    if not published:
        return 0.5
    age_days = max(0.0, (now - float(published)) / 86_400.0)
    # Smooth decay: 1.0 when brand new, 0.5 at FRESH_HALFLIFE_DAYS, ->0 with age.
    return 1.0 / (1.0 + age_days / config.FRESH_HALFLIFE_DAYS)


def _impression_penalty(impression: dict | None, now: float) -> float:
    """Multiplier in (0, 1] that demotes already-shown videos.

    The penalty fades as the last impression ages, so a video repeatedly shown
    today is pushed far down but recovers over the following days. A soft
    multiplier (not a hard drop) means a heavily-seen video can still backfill an
    otherwise-empty slot rather than leaving the feed short.
    """
    if not impression:
        return 1.0
    hours = max(0.0, (now - impression["last_shown"]) / 3600.0)
    decayed = impression["show_count"] * math.exp(-config.IMPRESSION_DECAY_PER_HOUR * hours)
    return 1.0 / (1.0 + config.IMPRESSION_PENALTY_STRENGTH * decayed)


def _channel_affinity(channel, affinity: dict[str, float] | None) -> float:
    """[0, 1] score for how strongly a profile favours a candidate's channel.
    `affinity` maps channel -> a pre-normalised 0–1 weight (watch share). Lifts
    videos from creators the profile watches a lot, the positive counterpart to
    channel suppression."""
    if not affinity or not channel:
        return 0.0
    return affinity.get(channel, 0.0)


def _tag_affinity(tags, boost_tags: set[str] | None) -> float:
    """[0, 1] overlap between a candidate's tags and the profile's top history
    tags. Two or more shared tags saturate the boost, so a single coincidental
    match nudges rather than dominates."""
    if not boost_tags or not tags:
        return 0.0
    overlap = len(boost_tags.intersection(tags))
    return min(overlap, 2) / 2.0


def _normalize(values: list[float]) -> list[float]:
    lo, hi = min(values), max(values)
    if hi <= lo:
        return [0.5 for _ in values]
    return [(v - lo) / (hi - lo) for v in values]


def rerank(
    candidates: list[dict],
    limit: int,
    now: float | None = None,
    boost_tags: set[str] | None = None,
    channel_affinity: dict[str, float] | None = None,
) -> list[str]:
    """Re-score and diversity-trim a candidate pool down to `limit` video ids.

    `boost_tags` is the profile's soft tag affinity (top history tags); it lifts
    candidates sharing those tags. `channel_affinity` lifts candidates from
    favourite creators. Both are distinct from a tapped chip, which is a hard
    retrieval filter applied before candidates ever reach this function.
    """
    if not candidates:
        return []
    now = now if now is not None else time.time()

    favourites = set(channel_affinity) if channel_affinity else set()
    sims = _normalize([c["score"] for c in candidates])
    scored: list[tuple[float, dict]] = []
    for c, sim_n in zip(candidates, sims):
        fresh = _freshness(c.get("published"), now)
        final = config.RANK_W_SIM * sim_n + config.RANK_W_FRESH * fresh
        final += config.TAG_BOOST * _tag_affinity(c.get("tags"), boost_tags)
        final += config.RANK_W_CHANNEL * _channel_affinity(c.get("channel"), channel_affinity)
        final *= _impression_penalty(c.get("impression"), now)
        scored.append((final, c))
    scored.sort(key=lambda t: t[0], reverse=True)

    return _apply_diversity(scored, limit, favourites)


def _apply_diversity(
    scored: list[tuple[float, dict]], limit: int, favourites: set[str] | None = None
) -> list[str]:
    """Greedy fill honouring per-channel / per-cluster caps.

    Candidates with an unknown (empty) channel are exempt from the channel cap —
    each unknown is treated as distinct rather than collapsed under one key.
    Favourite channels (heavily watched) get a higher cap (FAV_MAX_PER_CHANNEL)
    rather than full exemption, so binges pull more of a creator in without one
    favourite flooding an entire page.

    When the base caps can't fill `limit` (a thin or undiverse candidate pool),
    the caps are raised by one and the pass repeats, rather than the old
    "ignore caps entirely" backfill — which let one channel jump straight to 5+
    slots on a page whose cap was 2. Raising all caps uniformly each round means
    every channel reaches its base cap before any channel exceeds it, so a
    dominant creator only over-fills in proportion to how little else exists."""
    favourites = favourites or set()
    chosen: list[str] = []
    seen: set[str] = set()
    channel_counts: dict[str, int] = {}
    cluster_counts: dict[int, int] = {}

    def take(c: dict) -> None:
        chosen.append(c["video_id"])
        seen.add(c["video_id"])
        ch = c.get("channel")
        if ch:
            channel_counts[ch] = channel_counts.get(ch, 0) + 1
        cluster_counts[c["cluster"]] = cluster_counts.get(c["cluster"], 0) + 1

    slack = 0
    while len(chosen) < limit:
        any_unseen = False
        for _, c in scored:
            if len(chosen) >= limit:
                break
            if c["video_id"] in seen:
                continue
            any_unseen = True
            ch = c.get("channel")
            if ch:
                base = config.FAV_MAX_PER_CHANNEL if ch in favourites else config.MAX_PER_CHANNEL
                if channel_counts.get(ch, 0) >= base + slack:
                    continue
            if cluster_counts.get(c["cluster"], 0) >= config.MAX_PER_CLUSTER + slack:
                continue
            take(c)
        if not any_unseen:
            break  # genuinely out of candidates — return what we have
        slack += 1

    return chosen
