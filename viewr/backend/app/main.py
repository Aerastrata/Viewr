import asyncio
import logging
import random
import time
from collections import Counter, deque
from contextlib import asynccontextmanager
from itertools import zip_longest

import numpy as np
from fastapi import BackgroundTasks, FastAPI
from pydantic import BaseModel

from . import config
from .clustering import cluster_interests, cluster_labels
from .db import get_pool, init_schema
from .embedder import embed
from .piped import (
    get_channel_avatar,
    get_channel_videos,
    get_recommended,
    get_shorts_for_channels,
    get_trending,
    get_video_card,
    get_video_meta,
    search_videos,
)
from .feedback import feedback_excludes
from .impressions import fetch_impressions, record_impressions
from .ranking import rerank
from .tags import global_chips, normalize_keywords
from .time_context import select_seed_rows
from .vector_store import (
    cards_for_videos,
    collection_count,
    ensure_collection,
    existing_ids,
    get_vector,
    scroll_missing_avatars,
    scroll_missing_cards,
    scroll_missing_is_short,
    scroll_untagged,
    search_similar,
    set_card,
    set_tags,
    tags_for_videos,
    upsert_candidates,
    upsert_video,
    vectors_for_videos,
    videos_by_channels,
)

logger = logging.getLogger("ichnaea")

# How many recent watches to use when building the query vector
SEED_WINDOW = 10
# How many recent watches to treat as "seen" (excluded from results)
HISTORY_WINDOW = 50
# Channels from the last N watches are suppressed to break channel loops
CHANNEL_SUPPRESS_WINDOW = 5
# How many recent distinct watched videos to rebuild the corpus from
REBUILD_HISTORY_LIMIT = 100
# Watch-page "up next" seeded off the current video: share of each page drawn
# from the seed video's neighbours (the rest is general personalised picks), and
# how many seed picks to show between each woven-in general pick.
SEED_RATIO = 0.7
SEED_WEAVE_EVERY = 3
# Pause between card-backfill batches. Short because the backfill is a one-time
# backlog clear and each card already costs its own /streams round-trip.
BACKFILL_PAUSE = 3.0
# How many videos to pull from Piped search when replenishing a chip feed that
# the finite related-video corpus can't fill on its own.
SEARCH_INGEST_LIMIT = 30


@asynccontextmanager
async def lifespan(app: FastAPI):
    pool = await get_pool()
    await init_schema(pool)
    await ensure_collection()
    # No trending seed: the candidate corpus is built purely from what profiles
    # actually watch and the related videos of those watches. Seeding with
    # trending pollutes everyone's recommendations, so we don't. If the corpus
    # is empty (first boot), rebuild it from watch history in the background so
    # startup isn't blocked.
    if await collection_count() == 0:
        asyncio.create_task(rebuild_from_history(pool))
    # Back-fill tags/freshness onto candidates in the background so the chip bar
    # and freshness scoring have data to work with. Gated so it's inert until
    # the tag system is switched on.
    if config.TAGS_ENABLED:
        asyncio.create_task(enrichment_loop())
    # One-time backfill of render-ready card metadata onto candidates ingested
    # before card fields existed, so grids stop paying a per-video /streams fetch.
    # Runs ungated (the card path benefits every feed, tags on or off).
    asyncio.create_task(card_backfill_loop())
    # Second one-time pass: fill avatars onto points that have a card but no
    # avatar (ingested from sources that omit uploaderAvatar, e.g. channel
    # relatedStreams). Independent task — not chained behind the card backfill,
    # because that loop never returns while a no-title point keeps 500ing on
    # /streams, which would otherwise stall this pass forever.
    asyncio.create_task(avatar_backfill_loop())
    # One-time pass classifying pre-existing corpus points as Short (vertical) or
    # not, so videos ingested before aspect-ratio detection get filtered out of
    # the regular feed and sorted into the history Shorts row.
    asyncio.create_task(shorts_backfill_loop())
    yield
    await pool.close()


async def rebuild_from_history(pool) -> None:
    """Repopulate the candidate corpus from watch history only — no trending.

    Upserts each recently-watched video and ingests its related videos as the
    unwatched candidate pool the recommender retrieves over. Best-effort.
    """
    try:
        rows = await pool.fetch(
            """
            SELECT DISTINCT ON (video_id) video_id, title, description, channel
            FROM watch_history
            WHERE is_short = FALSE
            ORDER BY video_id, watched_at DESC
            """
        )
        rows = rows[:REBUILD_HISTORY_LIMIT]
        for r in rows:
            text = f"{r['title']} {r['description']} {r['channel']}"
            await upsert_video(r["video_id"], embed(text), r["channel"] or "")
        for r in rows:
            await ingest_recommended(r["video_id"])
        logger.info("rebuilt corpus from %d watched videos", len(rows))
    except Exception as exc:  # noqa: BLE001 — rebuild must never crash the app
        logger.warning("corpus rebuild failed: %s", exc)


async def enrich_video(video_id: str) -> None:
    """Resolve one candidate's tags (and fill in published/views) from the
    Piped /streams endpoint and patch them onto its Qdrant point. Writes an
    empty tag list when nothing resolves, so the point is marked done and the
    enrichment scan won't keep re-fetching it. Best-effort."""
    try:
        meta = await get_video_meta(video_id)
        tags = normalize_keywords(meta.get("keywords"), meta.get("genre"))
        is_short = bool(meta.get("is_short"))
        await set_tags(
            video_id, tags,
            published=meta.get("published"), views=meta.get("views"), is_short=is_short,
        )
        # A vertical clip the watch log recorded as a regular video (client can't
        # tell from the player) is corrected here so it drops out of the taste
        # seed and lands in the history Shorts row.
        if is_short:
            pool = await get_pool()
            await pool.execute(
                "UPDATE watch_history SET is_short = TRUE WHERE video_id = $1", video_id
            )
    except Exception as exc:  # noqa: BLE001 — enrichment must never crash a request
        logger.warning("tag enrichment failed for %s: %s", video_id, exc)


async def backfill_card(video_id: str) -> None:
    """Resolve one candidate's render-ready card metadata from /streams and patch
    it onto the point. Best-effort; a failure leaves the point card-less and the
    grid keeps falling back to a per-video fetch for it."""
    try:
        await set_card(video_id, await get_video_card(video_id))
    except Exception as exc:  # noqa: BLE001 — backfill must never crash startup
        logger.warning("card backfill failed for %s: %s", video_id, exc)


async def card_backfill_loop() -> None:
    """Walk the corpus once, filling card metadata onto points that lack it (one
    /streams call each, batch-capped to stay polite), then stop. New ingests
    already carry cards, so this only ever clears the pre-existing backlog."""
    while True:
        try:
            missing = await scroll_missing_cards(config.TAG_ENRICH_BATCH)
            if not missing:
                return
            for vid in missing:
                await backfill_card(vid)
            logger.info("card-backfilled %d candidates", len(missing))
        except Exception as exc:  # noqa: BLE001 — loop must survive transient errors
            logger.warning("card backfill pass failed: %s", exc)
        # One-time backlog clear, so keep batches close together (each card is its
        # own /streams call, which already paces it) rather than the slow tag cadence.
        await asyncio.sleep(BACKFILL_PAUSE)


async def backfill_avatar(video_id: str, author_id: str) -> None:
    """Fill one point's avatar. Prefer the video's own /streams card; if that
    fails or carries no avatar (deleted/unavailable video, which 500s) fall back
    to the channel's avatar via the stored author_id — so even a dead video still
    shows the creator's picture instead of bare initials. Best-effort."""
    try:
        card = await get_video_card(video_id)
        if card.get("avatar"):
            await set_card(video_id, card)
            return
    except Exception:  # noqa: BLE001 — dead video; fall through to channel avatar
        pass
    if author_id:
        try:
            avatar = await get_channel_avatar(author_id)
            if avatar:
                await set_card(video_id, {"avatar": avatar})
        except Exception as exc:  # noqa: BLE001 — backfill must never crash startup
            logger.warning("avatar channel fallback failed for %s: %s", video_id, exc)


async def avatar_backfill_loop() -> None:
    """One-time walk filling avatars onto points that have a card but no avatar.

    These were ingested from a source that omitted `uploaderAvatar` (channel
    `relatedStreams` notably), so they render with initials. `backfill_avatar`
    re-resolves each via /streams, falling back to the channel avatar when the
    video is dead. Walks by offset so it terminates even for the rare point that
    has no resolvable avatar at all (dead video and unknown channel)."""
    offset = None
    while True:
        try:
            rows, offset = await scroll_missing_avatars(config.TAG_ENRICH_BATCH, offset)
            for row in rows:
                await backfill_avatar(row["video_id"], row.get("author_id", ""))
            if rows:
                logger.info("avatar-backfilled %d candidates", len(rows))
            if offset is None:
                return
        except Exception as exc:  # noqa: BLE001 — backfill must never crash startup
            logger.warning("avatar backfill pass failed: %s", exc)
            return
        await asyncio.sleep(BACKFILL_PAUSE)


async def shorts_backfill_loop() -> None:
    """One-time walk classifying corpus points that predate Shorts detection.

    Reuses `enrich_video` (one /streams call per video) which now reads the frame
    aspect ratio and flags vertical clips, so videos ingested before Shorts
    detection get filtered out of the regular feed and their watch_history rows
    re-classified into the history Shorts row. Walked by offset so it visits every
    point once and then stops, even for dead videos whose /streams lookup fails."""
    offset = None
    while True:
        try:
            ids, offset = await scroll_missing_is_short(config.TAG_ENRICH_BATCH, offset)
            for vid in ids:
                await enrich_video(vid)
            if ids:
                logger.info("is_short-backfilled %d candidates", len(ids))
            if offset is None:
                return
        except Exception as exc:  # noqa: BLE001 — backfill must never crash startup
            logger.warning("is_short backfill pass failed: %s", exc)
            return
        await asyncio.sleep(BACKFILL_PAUSE)


async def enrichment_loop() -> None:
    """Periodically tag-enrich the oldest untagged candidates. Runs only while
    TAGS_ENABLED; one Piped call per video, batch-capped to stay polite."""
    while True:
        try:
            untagged = await scroll_untagged(config.TAG_ENRICH_BATCH)
            for vid in untagged:
                await enrich_video(vid)
            if untagged:
                logger.info("tag-enriched %d candidates", len(untagged))
        except Exception as exc:  # noqa: BLE001 — loop must survive transient errors
            logger.warning("enrichment loop pass failed: %s", exc)
        await asyncio.sleep(config.TAG_ENRICH_INTERVAL)


app = FastAPI(title="Ichnaea Engine", lifespan=lifespan)


async def ingest_videos(
    videos: list[dict],
    seed_tag: str | None = None,
    anchor: list[float] | None = None,
) -> int:
    """Embed and upsert candidate videos, skipping ones already stored.

    Each dict needs `videoId` and `title`/`author`; `description` is optional
    (recommendedVideos omit it, trending includes it). Returns the count of
    newly-ingested videos. This is what gives the recommender a corpus of
    *unwatched* candidates to search over.

    `seed_tag` stamps each new video with that single tag at ingest, so videos
    pulled by a chip's on-demand search are *immediately* retrievable by that
    chip's hard filter. The video is left un-`enriched`, so the background loop
    still resolves its full, accurate tag set later (which may refine or replace
    the seed tag).

    `anchor` is an optional parent embedding: when given (and the relevance gate
    is enabled), candidates whose cosine similarity to it falls below
    INGEST_RELEVANCE_MIN are dropped, keeping off-topic viral clips out of the
    corpus. Embeddings are unit-normalised, so dot product is cosine similarity.
    """
    by_id = {v["videoId"]: v for v in videos if v.get("videoId")}
    if not by_id:
        return 0

    have = await existing_ids(list(by_id))
    new = [v for vid, v in by_id.items() if vid not in have]

    gate = (
        np.asarray(anchor)
        if (anchor is not None and config.INGEST_RELEVANCE_GATE)
        else None
    )
    items = []
    for v in new:
        vector = embed(f"{v.get('title', '')} {v.get('description', '')} {v.get('author', '')}")
        # Drop candidates too dissimilar from the parent video they came from.
        if gate is not None and float(gate @ np.asarray(vector)) < config.INGEST_RELEVANCE_MIN:
            continue
        items.append(
            {
                "video_id": v["videoId"],
                "vector": vector,
                "channel": v.get("author", ""),
                # Single seed tag so chip-search ingests are instantly filterable;
                # omitted (None) for normal ingests so they stay fully enrichable.
                "tags": [seed_tag] if seed_tag else None,
                # `published` is absent from recommendedVideos and back-filled later
                # by enrichment; `viewCount` is present, so capture it now.
                "published": v.get("published"),
                "views": v.get("viewCount"),
                # Render-ready card metadata, so grids can skip the per-video /streams
                # fetch. Present on Piped cards; harmlessly empty on sources without it.
                "card": {
                    "title": v.get("title"),
                    "author_id": v.get("authorId"),
                    "length": v.get("lengthSeconds"),
                    "avatar": v.get("avatar"),
                    "published_text": v.get("publishedText"),
                },
            }
        )
    await upsert_candidates(items)
    return len(items)


async def ingest_recommended(video_id: str) -> None:
    """Pull a watched video's related videos and add them as candidates.

    Gates the related rail by similarity to the parent (the just-watched video's
    stored embedding) so off-topic viral clips in YouTube's related list don't
    pollute the shared corpus."""
    try:
        anchor = await get_vector(video_id)
        n = await ingest_videos(await get_recommended(video_id), anchor=anchor)
        logger.info("ingested %d candidates from %s recommendations", n, video_id)
    except Exception as exc:  # noqa: BLE001 — best-effort, never fail the watch
        logger.warning("recommended ingest failed for %s: %s", video_id, exc)


async def ingest_channel_uploads(channel_reps: dict[str, str]) -> None:
    """Stock the corpus with recent uploads from favourite channels.

    `channel_reps` maps a favourite channel name to one of its recently watched
    video ids; that id's stored card yields the channel id needed to call Piped.
    Runs off the request path — failures here must never break the feed."""
    if not channel_reps:
        return
    try:
        cards = await cards_for_videos(list(channel_reps.values()))
    except Exception:  # noqa: BLE001
        return
    for name, vid in channel_reps.items():
        cid = (cards.get(vid) or {}).get("authorId")
        if not cid:
            continue
        try:
            n = await ingest_videos(await get_channel_videos(cid))
            logger.info("ingested %d uploads from favourite channel %s", n, name)
        except Exception as exc:  # noqa: BLE001
            logger.warning("channel-upload ingest failed for %s: %s", name, exc)


async def ingest_tag_search(tag: str) -> list[dict]:
    """Grow the candidate pool for a chip from Piped search and return the
    matching video cards in relevance order.

    The corpus only grows from trending + related-videos-of-watches, so a chip's
    hard filter dead-ends at a small finite pool. Searching the tag term injects
    fresh on-topic videos (stamped with the tag so they're retrievable at once),
    letting a chip feed replenish as the user scrolls instead of running dry. The
    returned cards (carrying id + author) let the caller top the page up directly
    from the tag-correct hits when personalised retrieval still comes up short.
    Best-effort."""
    try:
        videos = await search_videos(tag, SEARCH_INGEST_LIMIT)
    except Exception as exc:  # noqa: BLE001 — replenish must never break the feed
        logger.warning("tag search ingest failed for %s: %s", tag, exc)
        return []
    await ingest_videos(videos, seed_tag=tag)
    return [v for v in videos if v.get("videoId")]


class WatchRequest(BaseModel):
    video_id: str
    title: str = ""
    description: str = ""
    channel: str = ""
    profile_id: str = "default"
    is_short: bool = False


@app.post("/watch", status_code=204)
async def watch(req: WatchRequest, background_tasks: BackgroundTasks) -> None:
    pool = await get_pool()

    # One row per (profile, video): a re-watch refreshes the timestamp/metadata
    # rather than appending a duplicate. Duplicate rows previously inflated watch
    # counts and let a few re-opened videos masquerade as a binge to the recommender.
    await pool.execute(
        "INSERT INTO watch_history"
        " (profile_id, video_id, title, description, channel, is_short)"
        " VALUES ($1, $2, $3, $4, $5, $6)"
        " ON CONFLICT (profile_id, video_id) DO UPDATE SET"
        " watched_at = NOW(), title = EXCLUDED.title,"
        " description = EXCLUDED.description, channel = EXCLUDED.channel,"
        " is_short = EXCLUDED.is_short",
        req.profile_id,
        req.video_id,
        req.title,
        req.description,
        req.channel,
        req.is_short,
    )

    # Shorts are logged above for seen-exclusion, but must not shape the corpus
    # or taste: their throwaway, swipe-fast nature drags unrelated viral content
    # into recommendations. Skip all corpus ingestion / enrichment for them.
    if req.is_short:
        return

    text = f"{req.title} {req.description} {req.channel}"
    vector = embed(text)
    await upsert_video(req.video_id, vector, req.channel)

    # Expand the candidate pool from this video's related videos, off the
    # request path so the watch log returns immediately.
    background_tasks.add_task(ingest_recommended, req.video_id)

    # Tag the just-watched video right away so the profile's chip affinity
    # reflects what they actually watch, without waiting for the periodic sweep.
    if config.TAGS_ENABLED:
        background_tasks.add_task(enrich_video, req.video_id)


class ShortSeenRequest(BaseModel):
    video_id: str
    profile_id: str = "default"


@app.post("/shorts/seen", status_code=204)
async def shorts_seen_mark(req: ShortSeenRequest) -> None:
    """Mark a Short as seen the moment the user lands on it (a scroll-past still
    counts). This is the Shorts shelf's dedup source — separate from watch_history,
    which only records the >=70% "watched" signal that feeds taste. Seeing a clip
    is enough to stop it resurfacing; it is not enough to shape recommendations."""
    pool = await get_pool()
    await pool.execute(
        "INSERT INTO shorts_seen (profile_id, video_id) VALUES ($1, $2)"
        " ON CONFLICT (profile_id, video_id) DO UPDATE SET seen_at = NOW()",
        req.profile_id,
        req.video_id,
    )


async def _cold_start(limit: int) -> dict:
    """Fallback when a profile has no history yet, or retrieval came up empty:
    fill the gap with Piped trending."""
    return {"video_ids": await get_trending(limit), "source": "trending"}


async def _finished_ids(pool, profile_id: str) -> list[str]:
    """Videos this profile watched past COMPLETION_THRESHOLD of their duration —
    treated as finished and permanently excluded from recommendations. Reads the
    frontend-owned `playback_progress` table; defensively returns [] if it isn't
    present yet (fresh deploy) so a missing table never breaks the feed."""
    try:
        rows = await pool.fetch(
            """
            SELECT video_id FROM playback_progress
            WHERE profile_id = $1 AND duration IS NOT NULL AND duration > 0
              AND position >= duration * $2
            """,
            profile_id,
            config.COMPLETION_THRESHOLD,
        )
    except Exception:
        return []
    return [r["video_id"] for r in rows]


@app.get("/recommendations")
async def recommendations(
    background_tasks: BackgroundTasks,
    limit: int = 20,
    profile_id: str = "default",
    exclude: str = "",
    tag: str = "",
    seed: str = "",
) -> dict:
    pool = await get_pool()

    # Only this profile's history shapes its taste vector / exclusions; the
    # candidate corpus in Qdrant stays shared across profiles.
    rows = await pool.fetch(
        """
        SELECT video_id, title, description, channel, watched_at
        FROM watch_history
        WHERE profile_id = $1 AND is_short = FALSE
        ORDER BY watched_at DESC
        LIMIT $2
        """,
        profile_id,
        HISTORY_WINDOW,
    )

    # `seed` is the watch page's current video: its stored embedding anchors the
    # "up next" list to what's being viewed. Resolve it up front so we can still
    # serve video-scoped suggestions even for a profile with no history yet.
    seed_vec = await get_vector(seed) if seed else None

    if not rows and seed_vec is None:
        return await _cold_start(limit)

    watched_ids = [r["video_id"] for r in rows]

    # Caller-supplied exclusions (videos already on screen). Merging these into
    # the retrieval filter makes "load more" pull the NEXT nearest neighbours and
    # "refresh" surface genuinely fresh picks, instead of re-returning the same
    # top results each call. The seed video itself is never suggested.
    extra_excludes = [v for v in exclude.split(",") if v]

    # Videos this profile watched to near-completion are treated as finished and
    # kept out for good — beyond the recent-history window above, so a video
    # finished long ago doesn't resurface. Resume/"continue watching" reads the
    # same playback_progress table directly and is unaffected.
    finished_ids = await _finished_ids(pool, profile_id)

    exclude_ids = list({*watched_ids, *extra_excludes, *finished_ids, *([seed] if seed else [])})

    # Channel affinity: count watches per channel so the creators a profile
    # watches a lot can be reinforced rather than only suppressed. `favourites`
    # are channels seen >= the threshold; `channel_affinity` maps each to a 0–1
    # watch-share used as a rerank boost. `fav_reps` keeps one recent video id per
    # favourite so the background task can resolve their channel id for upload
    # ingest.
    favourites: set[str] = set()
    channel_affinity: dict[str, float] = {}
    fav_reps: dict[str, str] = {}
    if config.CHANNEL_AFFINITY_ENABLED:
        counts: dict[str, int] = {}
        for r in rows:
            ch = r["channel"]
            if not ch:
                continue
            counts[ch] = counts.get(ch, 0) + 1
            fav_reps.setdefault(ch, r["video_id"])
        favourites = {ch for ch, c in counts.items() if c >= config.CHANNEL_AFFINITY_MIN_WATCHES}
        top = max(counts.values()) if counts else 0
        if top:
            channel_affinity = {ch: counts[ch] / top for ch in favourites}
        fav_reps = {ch: fav_reps[ch] for ch in favourites}

    # Suppress channels from the most recent watches to avoid channel loops —
    # but never suppress a favourite, since the whole point of affinity is to
    # show more of the creators the profile keeps coming back to.
    suppressed_channels = {
        r["channel"]
        for r in rows[:CHANNEL_SUPPRESS_WINDOW]
        if r["channel"] and r["channel"] not in favourites
    }

    # Fold in explicit negative feedback: hidden videos and (auto-)muted/blocked
    # channels are excluded from retrieval on both ranking paths. A blocked
    # channel overrides affinity — drop it from favourites too.
    if config.FEEDBACK_ENABLED:
        fb_videos, fb_channels = await feedback_excludes(pool, profile_id)
        exclude_ids = list({*exclude_ids, *fb_videos})
        suppressed_channels.update(fb_channels)
        favourites -= set(fb_channels)
        for ch in fb_channels:
            channel_affinity.pop(ch, None)
            fav_reps.pop(ch, None)
    suppressed_channels = list(suppressed_channels)

    # Cluster the seed window into distinct interests, then retrieve candidates
    # per interest and interleave — so a profile with several tastes gets recs
    # for each rather than a muddy average of all. When time context is on, the
    # seed leans toward watches from the current part of the day/week. A profile
    # with no history yet contributes no interests (seed-only retrieval below).
    if rows:
        if config.TIME_CONTEXT_ENABLED:
            seed_rows = select_seed_rows(rows, SEED_WINDOW)
        else:
            seed_rows = rows[:SEED_WINDOW]
        vectors = [embed(f"{r['title']} {r['description']} {r['channel']}") for r in seed_rows]
        interests = cluster_interests(vectors)
    else:
        interests = []

    # Tag system: a tapped chip (`tag`) is a hard retrieval filter; the profile's
    # top history tags are a soft re-rank boost. Both are inert unless enabled.
    require_tags = [tag] if (config.TAGS_ENABLED and tag) else None
    boost_tags = (
        set((await _personal_tags(watched_ids))[: config.CHIP_PERSONAL_COUNT])
        if (config.TAGS_ENABLED and watched_ids)
        else None
    )

    if seed_vec is not None:
        # Watch-page "up next": lead with the seed video's nearest neighbours so
        # suggestions are about what's playing, then weave in the profile's
        # general picks so the rail still feels personal and stays rich.
        seed_take = max(1, round(limit * SEED_RATIO))
        seed_hits = await search_similar(
            vector=seed_vec,
            limit=seed_take + len(exclude_ids),
            exclude_video_ids=exclude_ids,
            exclude_channels=suppressed_channels,
            require_tags=require_tags,
        )
        seed_ids = [h["video_id"] for h in seed_hits][:seed_take]
        general_ids = await retrieve_interleaved(
            interests, limit, list({*exclude_ids, *seed_ids}),
            suppressed_channels, profile_id,
            require_tags=require_tags, boost_tags=boost_tags,
            channel_affinity=channel_affinity,
        )
        results = _weave(seed_ids, general_ids, SEED_WEAVE_EVERY, limit)
        composed = False
    elif config.HOME_QUOTA_ENABLED and not tag and interests:
        # Home feed: bucket + interleave a guaranteed subscribed slice, an
        # established-interest lane, and an adjacent-discovery lane (§6).
        watched_names = {r["channel"] for r in rows if r["channel"]}
        results = await _compose_home(
            interests, limit, exclude_ids, suppressed_channels, profile_id,
            boost_tags, channel_affinity, favourites, watched_names, pool,
        )
        composed = True
    else:
        results = await retrieve_interleaved(
            interests, limit, exclude_ids, suppressed_channels, profile_id,
            require_tags=require_tags, boost_tags=boost_tags,
            channel_affinity=channel_affinity,
        )
        composed = False

    # Reserve a slice of the home feed for favourite creators: pull their other
    # videos from the corpus (newest first) and weave them through, so bingeing a
    # channel pulls more of it in. Skipped when a chip is tapped (that's a hard
    # topic filter the user asked for) and on the watch page (seed drives that).
    # When the Home quota composed the feed, favourites are already handled by the
    # established-interest lane — an extra reserve would stack on top and break the
    # quota proportions — so skip the weave but still keep the corpus stocked.
    if config.CHANNEL_AFFINITY_ENABLED and favourites and not tag and seed_vec is None:
        reserve = 0 if composed else round(limit * config.CHANNEL_AFFINITY_RATIO)
        if reserve > 0:
            taken = list(set(results) | set(exclude_ids))
            # Over-fetch so we have spread to choose from, then only top up
            # favourites that aren't already at the per-channel cap in `results`.
            # Retrieval already surfaces (and caps) favourites via affinity, so an
            # unconditional additive weave was stacking a favourite the feed was
            # already showing — the cause of one creator taking 5+ of 20 slots.
            fav = await videos_by_channels(list(favourites), taken, reserve * 4)
            res_cards = await cards_for_videos(results)
            ch_counts = Counter(
                (res_cards.get(v) or {}).get("author") for v in results
            )
            fav_ids: list[str] = []
            for it in fav:  # newest-first across favourites
                if len(fav_ids) >= reserve:
                    break
                ch = it.get("channel")
                if ch and ch_counts.get(ch, 0) >= config.FAV_MAX_PER_CHANNEL:
                    continue
                fav_ids.append(it["video_id"])
                if ch:
                    ch_counts[ch] += 1
            if fav_ids:
                results = _weave(results, fav_ids, config.CHANNEL_AFFINITY_WEAVE_EVERY, limit)
        # Keep the corpus stocked with these creators' latest uploads (off the
        # request path) so future pages have more of them to surface.
        background_tasks.add_task(
            ingest_channel_uploads, dict(list(fav_reps.items())[: config.CHANNEL_AFFINITY_TOP_N])
        )

    # Chip feeds dead-end at the finite related-video corpus: a hard tag filter
    # quickly exhausts the tagged pool and the page comes back short. When that
    # happens, grow the pool from Piped search for the tag, then fill the page —
    # first with personalised picks over the now-larger corpus, then straight
    # from the tag-correct search hits — so chip scroll replenishes like home.
    if config.TAGS_ENABLED and tag and len(results) < limit:
        searched = await ingest_tag_search(tag)
        if searched:
            taken = set(results) | set(exclude_ids)
            if interests:
                more = await retrieve_interleaved(
                    interests, limit, list(taken), suppressed_channels, profile_id,
                    require_tags=require_tags, boost_tags=boost_tags,
                )
                for vid in more:
                    if len(results) >= limit:
                        break
                    if vid not in taken:
                        results.append(vid)
                        taken.add(vid)
            # Top up from the raw search hits, still honouring channel suppression
            # and feedback (blocked/muted channels) so replenish can't reintroduce
            # videos the profile has pushed away.
            suppressed_set = set(suppressed_channels)
            for v in searched:
                if len(results) >= limit:
                    break
                vid = v["videoId"]
                if vid in taken or v.get("author") in suppressed_set:
                    continue
                results.append(vid)
                taken.add(vid)

    if not results:
        return await _cold_start(limit)

    # Remember what we served so later pages/sessions can demote these. Off the
    # request path; failures here must never break the feed.
    if config.IMPRESSION_DEDUP_ENABLED:
        background_tasks.add_task(record_impressions, pool, profile_id, results)

    # Hand back render-ready cards alongside the ids (same order). The grid paints
    # straight from these and only falls back to a per-video fetch for ids whose
    # card metadata hasn't been filled yet — so ordering/relevance is unchanged.
    cards = await cards_for_videos(results)
    return {
        "video_ids": results,
        "source": "recommendations",
        "cards": [cards.get(v) for v in results],
    }


def _weave(primary: list[str], secondary: list[str], every: int, limit: int) -> list[str]:
    """Interleave two id lists, taking `every` from `primary` for each one from
    `secondary`, so secondary picks are sprinkled through rather than tacked on
    the end. De-dupes and caps at `limit`; trailing remainder of whichever list
    is longer fills any gap."""
    out: list[str] = []
    seen: set[str] = set()
    pi = si = 0
    while (pi < len(primary) or si < len(secondary)) and len(out) < limit:
        for _ in range(every):
            if pi >= len(primary):
                break
            vid = primary[pi]
            pi += 1
            if vid not in seen:
                seen.add(vid)
                out.append(vid)
                if len(out) >= limit:
                    return out
        if si < len(secondary):
            vid = secondary[si]
            si += 1
            if vid not in seen:
                seen.add(vid)
                out.append(vid)
    return out


def _round_robin_by_channel(
    items: list[dict], limit: int, per_channel: int
) -> list[str]:
    """Pick up to `limit` video ids from `items`, sweeping one per channel per
    round (channels in first-seen order) and at most `per_channel` from any one —
    so a lane built from several channels spreads across them rather than stacking
    whichever contributed the most items."""
    by_ch: dict[str, list[str]] = {}
    order: list[str] = []
    for it in items:
        ch = it.get("channel") or ""
        if ch not in by_ch:
            by_ch[ch] = []
            order.append(ch)
        by_ch[ch].append(it["video_id"])
    out: list[str] = []
    depth = 0
    while len(out) < limit and depth < per_channel:
        progressed = False
        for ch in order:
            if len(out) >= limit:
                break
            lst = by_ch[ch]
            if depth < len(lst):
                out.append(lst[depth])
                progressed = True
        if not progressed:
            break
        depth += 1
    return out


def _compose_quota(lanes: list[tuple[list[str], float]], limit: int) -> list[str]:
    """Bucket → interleave for the Home quota (§6).

    Each lane carries a target weight. Targets are allocated proportionally,
    capped by what each lane actually has, and any shortfall (e.g. no
    subscriptions) is redistributed to lanes that still have items — so an empty
    lane never leaves the page short. The per-lane prefixes are then round-robined
    so the page reads as a deliberate mix rather than three stacked blocks, and
    any remaining gap is backfilled from the leftovers."""
    # De-dupe within and across lanes (earlier lanes win).
    seen: set[str] = set()
    lists: list[list[str]] = []
    for ids, _ in lanes:
        keep: list[str] = []
        for v in ids:
            if v not in seen:
                seen.add(v)
                keep.append(v)
        lists.append(keep)
    weights = [max(0.0, w) for _, w in lanes]
    avail = [len(l) for l in lists]
    total_w = sum(weights) or 1.0

    target = [min(int(limit * w / total_w), a) for w, a in zip(weights, avail)]
    # Hand out any remaining slots to lanes with spare items, weight-priority order.
    order = sorted(range(len(lists)), key=lambda i: weights[i], reverse=True)
    guard = 0
    while sum(target) < limit and any(target[i] < avail[i] for i in range(len(lists))):
        for i in order:
            if sum(target) >= limit:
                break
            if target[i] < avail[i]:
                target[i] += 1
        guard += 1
        if guard > limit + 5:
            break

    picks = [lists[i][: target[i]] for i in range(len(lists))]
    out: list[str] = []
    pos = [0] * len(picks)
    while len(out) < limit:
        added = False
        for i in range(len(picks)):
            if pos[i] < len(picks[i]):
                out.append(picks[i][pos[i]])
                pos[i] += 1
                added = True
                if len(out) >= limit:
                    break
        if not added:
            break

    if len(out) < limit:  # backfill from leftovers beyond each lane's target
        chosen = set(out)
        for i in range(len(lists)):
            for v in lists[i][target[i]:]:
                if len(out) >= limit:
                    break
                if v not in chosen:
                    out.append(v)
                    chosen.add(v)
    return out[:limit]


async def _compose_home(
    interests,
    limit: int,
    exclude_ids: list[str],
    suppressed_channels: list[str],
    profile_id: str,
    boost_tags,
    channel_affinity,
    favourites: set[str],
    watched_names: set[str],
    pool,
) -> list[str]:
    """Assemble the Home feed from three interleaved lanes (§6):

    - **subscribed** — recent corpus uploads from channels the profile follows,
      round-robined per channel. A guaranteed slice, so subscriptions are visible
      instead of having to win the ranked pool.
    - **established interest** — the taste retrieval, restricted to creators the
      profile already watches (in history or favourites).
    - **adjacent discovery** — the same taste retrieval, but creators the profile
      does *not* already watch, so every page carries genuinely new channels.

    The interest lanes come from one over-fetched `retrieve_interleaved` pull
    (already re-ranked + channel/cluster-capped), split by whether each
    candidate's channel is already known to the profile."""
    # Channel (author name) for every candidate we might place, for the final cap.
    author_of: dict[str, str] = {}

    # Lane A: subscribed uploads.
    sub_ids: list[str] = []
    sub_names = await _subscribed_channel_names(pool, profile_id)
    if sub_names:
        subs = await videos_by_channels(list(sub_names), exclude_ids, limit)
        for it in subs:
            author_of[it["video_id"]] = it.get("channel") or ""
        sub_ids = _round_robin_by_channel(subs, limit, config.MAX_PER_CHANNEL)

    # Lanes B/C: over-fetch the taste pool, then split by channel novelty.
    interest_ids = await retrieve_interleaved(
        interests, limit * 2, exclude_ids, suppressed_channels, profile_id,
        require_tags=None, boost_tags=boost_tags, channel_affinity=channel_affinity,
    )
    cards = await cards_for_videos(interest_ids)
    known = set(watched_names) | set(favourites)
    sub_set = set(sub_ids)
    established: list[str] = []
    adjacent: list[str] = []
    for vid in interest_ids:
        ch = (cards.get(vid) or {}).get("author") or ""
        author_of[vid] = ch
        if vid in sub_set:
            continue  # already guaranteed by the subscribed lane
        (established if (ch and ch in known) else adjacent).append(vid)

    est_weight = max(0.0, 1.0 - config.HOME_SUB_QUOTA - config.HOME_ADJ_QUOTA)
    composed = _compose_quota(
        [
            (sub_ids, config.HOME_SUB_QUOTA),
            (established, est_weight),
            (adjacent, config.HOME_ADJ_QUOTA),
        ],
        limit,
    )

    # Final favourite-aware per-channel cap over the interleaved result — the
    # over-fetched taste pull can carry many from one creator, and the quota
    # interleave doesn't re-cap. Backfill from leftovers so the page still fills.
    def _cap(ch: str) -> int:
        return config.FAV_MAX_PER_CHANNEL if ch in favourites else config.MAX_PER_CHANNEL

    out: list[str] = []
    counts: dict[str, int] = {}

    def _try_add(vid: str) -> bool:
        ch = author_of.get(vid, "")
        if ch:
            if counts.get(ch, 0) >= _cap(ch):
                return False
            counts[ch] = counts.get(ch, 0) + 1
        out.append(vid)
        return True

    for vid in composed:
        if len(out) >= limit:
            break
        _try_add(vid)
    if len(out) < limit:
        chosen = set(out)
        for vid in [*sub_ids, *established, *adjacent]:
            if len(out) >= limit:
                break
            if vid not in chosen and _try_add(vid):
                chosen.add(vid)
    return out[:limit]


async def retrieve_interleaved(
    interests: list[tuple[list[float], float]],
    limit: int,
    watched_ids: list[str],
    suppressed_channels: list[str],
    profile_id: str = "default",
    require_tags: list[str] | None = None,
    boost_tags: set[str] | None = None,
    channel_affinity: dict[str, float] | None = None,
) -> list[str]:
    """Query each interest centroid and combine the results.

    Over-fetches per interest so that, after de-duping across interests and
    dropping watched videos, we can still fill `limit`. Larger interests are
    queried first (they're sorted by weight) so they win ties.

    When ranking is enabled the pooled candidates are handed to the re-ranker
    (freshness + diversity caps); otherwise they're round-robined exactly as
    before, so flipping the flag off restores the original behaviour.
    """
    if not interests:
        return []

    # Pull extra headroom only when the re-ranker will use it.
    fetch = int(limit * config.RANKING_OVERFETCH) if config.RANKING_ENABLED else limit
    fetch = max(fetch, limit)

    # Budget each interest's candidate pull by its weight (share of the seed
    # window) so the dominant taste supplies most candidates and a minor interest
    # contributes proportionally — not an equal slice that lets a small interest
    # flood the rerank pool. Floor at `limit` so even a small interest can fill a
    # page if it's the only on-topic source after de-duping.
    per_interest = await asyncio.gather(
        *(
            search_similar(
                # A touch of noise per centroid for serendipity.
                vector=(np.asarray(centroid) + np.random.normal(0, 0.01, len(centroid))).tolist(),
                limit=max(limit, int(fetch * weight)),
                exclude_video_ids=watched_ids,
                exclude_channels=suppressed_channels,
                require_tags=require_tags,
            )
            for centroid, weight in interests
        )
    )

    if config.RANKING_ENABLED:
        # Flatten across interests, keeping each video's best similarity and the
        # cluster it scored highest in (used for the per-cluster diversity cap).
        best: dict[str, dict] = {}
        for cluster_idx, results in enumerate(per_interest):
            for r in results:
                vid = r["video_id"]
                if vid not in best or r["score"] > best[vid]["score"]:
                    best[vid] = {**r, "cluster": cluster_idx}
        candidates = list(best.values())
        # Attach prior-impression info so the re-ranker can demote repeats.
        if config.IMPRESSION_DEDUP_ENABLED:
            pool = await get_pool()
            seen_before = await fetch_impressions(
                pool, profile_id, [c["video_id"] for c in candidates]
            )
            for c in candidates:
                c["impression"] = seen_before.get(c["video_id"])
        return rerank(candidates, limit, boost_tags=boost_tags, channel_affinity=channel_affinity)

    interleaved: list[str] = []
    seen: set[str] = set()
    for tier in zip_longest(*per_interest):
        for r in tier:
            if r is None or r["video_id"] in seen:
                continue
            seen.add(r["video_id"])
            interleaved.append(r["video_id"])
            if len(interleaved) >= limit:
                return interleaved
    return interleaved


async def _personal_tags(video_ids: list[str]) -> list[str]:
    """A profile's canonical tags ordered by how often they appear across its
    watch history (most-watched first). Drives both the soft re-rank boost and
    the personalised chips."""
    if not video_ids:
        return []
    tag_map = await tags_for_videos(video_ids)
    counts: dict[str, int] = {}
    for tags in tag_map.values():
        for t in tags:
            counts[t] = counts.get(t, 0) + 1
    return [t for t, _ in sorted(counts.items(), key=lambda kv: (-kv[1], kv[0]))]


@app.get("/chips")
async def chips(profile_id: str = "default") -> dict:
    """Chip bar contents: the profile's most-watched tags first (personalised),
    padded out with the global baseline so the bar is never sparse. Returns an
    empty list when the tag system is off, so the UI can hide the bar."""
    if not config.TAGS_ENABLED:
        return {"chips": []}

    pool = await get_pool()
    rows = await pool.fetch(
        """
        SELECT DISTINCT video_id
        FROM watch_history
        WHERE profile_id = $1 AND is_short = FALSE
        ORDER BY video_id
        LIMIT $2
        """,
        profile_id,
        REBUILD_HISTORY_LIMIT,
    )
    personal = (await _personal_tags([r["video_id"] for r in rows]))[: config.CHIP_PERSONAL_COUNT]

    ordered = list(personal)
    for t in global_chips():
        if t not in ordered:
            ordered.append(t)
    return {"chips": ordered}


async def _subscribed_channels(pool, profile_id: str) -> set[str]:
    """Channel ids the profile is subscribed to (empty if the table is absent —
    subscriptions are frontend-owned, so a fresh backend mustn't hard-fail)."""
    try:
        rows = await pool.fetch(
            "SELECT channel_id FROM subscriptions WHERE profile_id = $1", profile_id
        )
    except Exception:
        return set()
    return {r["channel_id"] for r in rows if r["channel_id"]}


async def _subscribed_channel_names(pool, profile_id: str) -> set[str]:
    """Subscribed channels' display names — the corpus is keyed by channel name
    (not id), so the Home quota's subscribed lane matches on these."""
    try:
        rows = await pool.fetch(
            "SELECT author FROM subscriptions WHERE profile_id = $1 AND author IS NOT NULL",
            profile_id,
        )
    except Exception:
        return set()
    return {r["author"] for r in rows if r["author"]}


def _cluster_label(tags: list[str], channels: list[str]) -> str:
    """A human name for an interest cluster: its most common tag, falling back to
    its most-watched channel, falling back to a generic label."""
    if tags:
        return max(set(tags), key=tags.count)
    if channels:
        return max(set(channels), key=channels.count)
    return "Mixed interest"


def _top_counts(values: list[str], n: int) -> list[dict]:
    counts: dict[str, int] = {}
    for v in values:
        if v:
            counts[v] = counts.get(v, 0) + 1
    return [
        {"name": k, "count": c}
        for k, c in sorted(counts.items(), key=lambda kv: (-kv[1], kv[0]))[:n]
    ]


@app.get("/taste")
async def taste(profile_id: str = "default") -> dict:
    """Everything the rec engine has inferred about a profile. Three views:
      - `tags`: canonical tags from watch history (count + 0–1 weight) — the
        aggregate soft-boost.
      - `interests`: the actual taste clusters the engine builds, each with its
        member videos/channels/tags, so the page can show "what the engine saved".
      - `creators`: channels by watch count, with channelId/avatar and whether the
        profile is already subscribed, so heavy-watch creators can be subscribed
        to from here.
    Powers the "Your data" page. Returns an empty profile when tags are off."""
    if not config.TAGS_ENABLED:
        return {
            "tags": [], "interests": [], "creators": [],
            "videos": 0, "tagged": 0, "enabled": False,
        }

    pool = await get_pool()
    rows = await pool.fetch(
        """
        SELECT DISTINCT ON (video_id) video_id, title, channel
        FROM watch_history
        WHERE profile_id = $1 AND is_short = FALSE
        ORDER BY video_id, watched_at DESC
        LIMIT $2
        """,
        profile_id,
        REBUILD_HISTORY_LIMIT,
    )
    video_ids = [r["video_id"] for r in rows]
    tag_map = await tags_for_videos(video_ids)

    counts: dict[str, int] = {}
    tagged = 0
    for tags in tag_map.values():
        if tags:
            tagged += 1
        for t in tags:
            counts[t] = counts.get(t, 0) + 1

    top = max(counts.values()) if counts else 0
    items = [
        {"tag": t, "count": c, "weight": (c / top if top else 0.0)}
        for t, c in sorted(counts.items(), key=lambda kv: (-kv[1], kv[0]))
    ]

    interests = await _build_interests(video_ids, rows, tag_map)
    creators = await _build_creators(pool, profile_id, rows)

    return {
        "tags": items,
        "interests": interests,
        "creators": creators,
        "videos": len(video_ids),
        "tagged": tagged,
        "enabled": True,
    }


async def _build_interests(video_ids, rows, tag_map) -> list[dict]:
    """Re-cluster the profile's stored watch embeddings into interest groups and
    describe each: its label, size, 0–1 weight (share of watches) and the member
    videos/channels/tags — the centroids the data page lets you expand."""
    vec_map = await vectors_for_videos(video_ids)
    ordered = [v for v in video_ids if v in vec_map]
    if not ordered:
        return []
    labels = cluster_labels([vec_map[v] for v in ordered])
    by_vid = {r["video_id"]: r for r in rows}

    groups: dict[int, list[str]] = {}
    for vid, lbl in zip(ordered, labels):
        groups.setdefault(int(lbl), []).append(vid)

    total = len(ordered)
    out: list[dict] = []
    for lbl, vids in groups.items():
        ctags = [t for v in vids for t in tag_map.get(v, [])]
        channels = [by_vid[v]["channel"] for v in vids if by_vid[v]["channel"]]
        out.append({
            "id": lbl,
            "label": _cluster_label(ctags, channels),
            "size": len(vids),
            "weight": len(vids) / total,
            "tags": _top_counts(ctags, 6),
            "channels": _top_counts(channels, 5),
            "videos": [
                {"videoId": v, "title": by_vid[v]["title"] or ""}
                for v in vids[:8]
            ],
        })
    out.sort(key=lambda c: c["weight"], reverse=True)
    return out


async def _build_creators(pool, profile_id, rows) -> list[dict]:
    """Channels ranked by watch count, with the channelId/avatar resolved from the
    corpus (watch_history only stores the name) and whether the profile already
    subscribes — so a heavily-watched creator can be subscribed to from here."""
    counts: dict[str, int] = {}
    reps: dict[str, str] = {}
    for r in rows:
        ch = r["channel"]
        if not ch:
            continue
        counts[ch] = counts.get(ch, 0) + 1
        reps.setdefault(ch, r["video_id"])

    if not counts:
        return []

    cards = await cards_for_videos(list(reps.values()))
    subscribed = await _subscribed_channels(pool, profile_id)

    out: list[dict] = []
    for ch, c in sorted(counts.items(), key=lambda kv: (-kv[1], kv[0])):
        card = cards.get(reps[ch]) or {}
        channel_id = card.get("authorId") or ""
        out.append({
            "channel": ch,
            "channelId": channel_id,
            "avatar": card.get("avatar") or "",
            "count": c,
            "subscribed": bool(channel_id and channel_id in subscribed),
        })
    return out


# Last-resort Shorts sources: only used for a profile with no taste *and* no
# subscriptions (a genuinely cold install), so the rail is never empty. Any
# profile with watch history or subs is sourced from discovery instead.
_DEFAULT_SHORTS_CHANNELS = [
    "UCX6OQ3DkcsbYNE6H8uQQuVA",  # MrBeast
    "UCq-Fj5jknLsUf-MWSy4_brA",  # T-Series
    "UCbCmjCuTUZos6Inko4u57UQ",  # Cocomelon
    "UCpEhnqL0y41EpW2TvWAHD7Q",  # SET India
]
_SHORTS_TTL = 300  # seconds — how long a discovered Shorts pool is reused.
# How many creators to source the shelf from per rebuild. get_shorts_for_channels
# caps its own fan-out to 8, so with >8 here a different 8 are sampled each
# rebuild (the list is shuffled), widening discovery over time.
_SHORTS_DISCOVERY_CHANNELS = 30
# Size of the discovered pool cached per profile; a rotating, deduped window of
# `limit` is served from it so consecutive loads differ without re-hitting Piped.
# Large enough that a single build sustains a long infinite-scroll session before
# `?refresh` pulls a freshly-sampled batch.
_SHORTS_POOL_SIZE = 120
# Recently-served Shorts ids remembered per profile, so the shelf doesn't replay
# the same clips on the next load/scroll within a pool's lifetime.
_SHORTS_RECENT_MEMORY = 240

# profile -> (expiry, discovered pool of shorts cards)
_shorts_pool: dict[str, tuple[float, list[dict]]] = {}
# profile -> recently-served short ids (bounded FIFO for cross-call dedup)
_shorts_seen: dict[str, deque] = {}


async def _short_watch_channels(pool, profile_id: str) -> list[str]:
    """Channel ids this profile actually watches Shorts from — the Shorts feed's
    OWN signal, distinct from long-form taste.

    Shorts aren't in the Qdrant corpus, so a watched Short can't be resolved to a
    channel after the fact; instead we join the >=70% `is_short` watches to
    `shorts_catalog`, which records each served Short's channel at serve time.
    Recency-ordered and deduped — these lead Shorts discovery."""
    rows = await pool.fetch(
        """
        SELECT sc.channel_id
        FROM watch_history wh
        JOIN shorts_catalog sc ON sc.video_id = wh.video_id
        WHERE wh.profile_id = $1 AND wh.is_short = TRUE AND sc.channel_id IS NOT NULL
        ORDER BY wh.watched_at DESC
        LIMIT $2
        """,
        profile_id,
        HISTORY_WINDOW,
    )
    out: list[str] = []
    seen: set[str] = set()
    for r in rows:
        cid = r["channel_id"]
        if cid and cid not in seen:
            seen.add(cid)
            out.append(cid)
    return out


async def _catalog_shorts(pool, cards: list[dict]) -> None:
    """Record served Shorts' channels so future watches of them become a
    short-form taste signal (see `_short_watch_channels`). Best-effort."""
    values = [
        (c["videoId"], c.get("channelId"), c.get("author"))
        for c in cards
        if c.get("videoId")
    ]
    if not values:
        return
    try:
        await pool.executemany(
            """
            INSERT INTO shorts_catalog (video_id, channel_id, author)
            VALUES ($1, $2, $3)
            ON CONFLICT (video_id) DO UPDATE SET
                channel_id = COALESCE(EXCLUDED.channel_id, shorts_catalog.channel_id),
                author = COALESCE(EXCLUDED.author, shorts_catalog.author)
            """,
            values,
        )
    except Exception as exc:  # noqa: BLE001 — cataloguing must never break the shelf
        logger.warning("shorts catalog upsert failed: %s", exc)


async def _discovery_shorts_channels(
    pool, profile_id: str, rows: list, short_channels: list[str]
) -> list[str]:
    """Channel ids to source the Shorts shelf from — **short-form taste first**.

    Leads with the channels this profile actually watches Shorts from
    (`short_channels`, its own short-form signal), so the shelf reflects
    short-form behaviour rather than long-form taste. It then expands via the home
    feed's interest-clustered retrieval to discover NEW short-makers aligned to
    taste, then subscriptions; the curated defaults are a cold-start last resort.
    The short-form lead is kept in front (always sampled); the discovery tail is
    shuffled for cross-rebuild variety."""
    seen: set[str] = set()
    lead: list[str] = []
    for cid in short_channels:
        if cid and cid not in seen:
            seen.add(cid)
            lead.append(cid)

    tail: list[str] = []

    def _add_tail(cid: str | None) -> None:
        if cid and cid not in seen:
            seen.add(cid)
            tail.append(cid)

    # Discovery: long-form interest retrieval → channels, to surface short-makers
    # aligned to taste that the profile doesn't already watch Shorts from.
    if rows:
        seed_rows = (
            select_seed_rows(rows, SEED_WINDOW)
            if config.TIME_CONTEXT_ENABLED
            else rows[:SEED_WINDOW]
        )
        vectors = [embed(f"{r['title']} {r['description']} {r['channel']}") for r in seed_rows]
        interests = cluster_interests(vectors)
        if interests:
            cand_ids = await retrieve_interleaved(
                interests, _SHORTS_DISCOVERY_CHANNELS * 4, [], [], profile_id
            )
            cards = await cards_for_videos(cand_ids)
            for vid in cand_ids:
                _add_tail((cards.get(vid) or {}).get("authorId"))

    for cid in await _subscribed_channels(pool, profile_id):
        _add_tail(cid)

    random.shuffle(tail)
    ordered = lead + tail
    return ordered[:_SHORTS_DISCOVERY_CHANNELS] or list(_DEFAULT_SHORTS_CHANNELS)


async def _seen_short_ids(pool, profile_id: str) -> set[str]:
    """Video ids this profile has already seen within the seen-exclusion window.

    Reads the dedicated `shorts_seen` table, which the client populates the moment
    a clip is shown (a scroll-past counts). Keeping this separate from
    watch_history means dedup reacts to *seeing* a Short — sooner and broader than
    the >=70% "watched" bar that feeds taste — and it survives restarts, so a seen
    clip won't resurface until it ages past SHORTS_SEEN_DAYS."""
    rows = await pool.fetch(
        """
        SELECT video_id FROM shorts_seen
        WHERE profile_id = $1
          AND seen_at >= NOW() - ($2 || ' days')::interval
        """,
        profile_id,
        str(config.SHORTS_SEEN_DAYS),
    )
    return {r["video_id"] for r in rows}


@app.get("/shorts")
async def shorts(profile_id: str = "default", limit: int = 24, refresh: bool = False) -> dict:
    """A Shorts shelf for the home page, sourced from discovery.

    Real Shorts (NewPipe `isShort`) are pulled from the creators the engine would
    recommend to this profile (interest-clustered retrieval) plus its
    subscriptions — not just the profile's own subs. A pool is cached per profile
    and a rotating, deduped window is served from it each call, so scrolling or
    refreshing surfaces fresh clips instead of replaying the same top slice. The
    pool rebuilds (with a freshly shuffled channel sample) once the TTL lapses."""
    now = time.time()
    cached = _shorts_pool.get(profile_id)
    # `refresh` (sent by the client's infinite-scroll load-more) forces a rebuild
    # from a freshly-shuffled channel sample, so new Shorts keep arriving instead
    # of re-serving the cached pool once its unseen items run out.
    if not cached or cached[0] <= now or not cached[1] or refresh:
        pool = await get_pool()
        rows = await pool.fetch(
            """
            SELECT video_id, title, description, channel, watched_at
            FROM watch_history
            WHERE profile_id = $1 AND is_short = FALSE
            ORDER BY watched_at DESC
            LIMIT $2
            """,
            profile_id,
            HISTORY_WINDOW,
        )
        # The Shorts feed's own signal: channels this profile watches Shorts from,
        # resolved via shorts_catalog. Leads discovery so the shelf reflects
        # short-form behaviour, not long-form taste.
        short_channels = await _short_watch_channels(pool, profile_id)
        channels = await _discovery_shorts_channels(
            pool, profile_id, rows, short_channels
        )
        # (Discovery already shuffles its tail while keeping the short-form lead in
        # front, so the sampled 8 rotate across rebuilds without dropping the
        # channels the profile actually watches Shorts from.)
        pool_cards = await get_shorts_for_channels(channels, limit=_SHORTS_POOL_SIZE)
        # Record each served Short's channel so future watches feed the signal above.
        await _catalog_shorts(pool, pool_cards)
        _shorts_pool[profile_id] = (now + _SHORTS_TTL, pool_cards)
        cached = _shorts_pool[profile_id]

    pool_cards = cached[1]
    pool = await get_pool()
    recent = _shorts_seen.setdefault(profile_id, deque(maxlen=_SHORTS_RECENT_MEMORY))
    recent_set = set(recent)
    # Durable, restart-surviving record of shorts seen in the last N days.
    seen_ids = await _seen_short_ids(pool, profile_id)

    # Fill the page in tiers so genuinely fresh clips always lead and previously
    # watched ones only ever resurface as a last resort (the "cycle back after a
    # long time" the user asked for, kept rare):
    #   1. never served this session AND not watched within the window
    #   2. watched long ago but not served this session
    #   3. anything left (served this session too) — only to avoid a short shelf
    out: list[dict] = []
    picked: set[str] = set()

    def _fill(predicate) -> None:
        for c in pool_cards:
            if len(out) >= limit:
                return
            vid = c["videoId"]
            if vid not in picked and predicate(vid):
                out.append(c)
                picked.add(vid)

    _fill(lambda v: v not in recent_set and v not in seen_ids)
    _fill(lambda v: v not in recent_set)
    _fill(lambda v: True)

    for c in out:
        recent.append(c["videoId"])
    return {"shorts": out}


class CardsRequest(BaseModel):
    video_ids: list[str]


@app.post("/cards")
async def cards(req: CardsRequest) -> dict:
    """Render-ready cards for an arbitrary set of video ids — used by the library
    and history pages, which store only ids and need full metadata (avatar,
    duration, views, published) to paint feed-style rows. Returns
    {cards: {video_id: card}} for the ids the corpus has, so callers fall back to
    a per-video fetch only for the not-yet-filled minority."""
    return {"cards": await cards_for_videos(req.video_ids)}


@app.get("/health")
async def health() -> dict:
    return {"status": "ok"}
