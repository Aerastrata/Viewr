"""Piped data source for the rec engine.

This module is the rec engine's data source, backed by a self-hosted Piped
backend (NewPipeExtractor). Every function returns the SAME canonical card
dicts the engine already consumes — `ingest_videos`/`enrich_video`/`_cold_start`
use them unchanged.

Piped maps onto the three things the engine needs:
  - trending video ids          → GET /trending?region=US
  - a watched video's related   → GET /streams/{id} .relatedStreams
  - enrichment meta (tags etc.) → GET /streams/{id}

Server-side only — reaches piped-backend over the Docker `homelab` network.
"""
import asyncio
import os
import re

import httpx

from .db import get_pool

_DEFAULT_PIPED_URL = "http://piped-backend:8080"
_url_cache: str | None = None


async def piped_url() -> str:
    """The Piped backend base URL.

    Prefers the `piped_url` row in the shared `app_config` table (so a future
    instance-settings screen can re-point it), then the `PIPED_API_URL` env var
    the frontend also honours, then the bundled-stack default.
    """
    global _url_cache
    if _url_cache is not None:
        return _url_cache
    try:
        pool = await get_pool()
        value = await pool.fetchval(
            "SELECT value FROM app_config WHERE key = 'piped_url'"
        )
        if value:
            _url_cache = value.rstrip("/")
            return _url_cache
    except Exception:
        # Table may not exist yet on a fresh deployment — fall back below.
        pass
    return os.environ.get("PIPED_API_URL", _DEFAULT_PIPED_URL).rstrip("/")


def _parse_video_id(url: str | None) -> str:
    """Pull the 11-char video id from a Piped `/watch?v=ID` url (or a bare id)."""
    if not url:
        return ""
    m = re.search(r"[?&]v=([\w-]{11})", url) or re.fullmatch(r"([\w-]{11})", url)
    return m.group(1) if m else ""


def _to_card(item: dict) -> dict:
    """Piped stream card (trending/relatedStreams) → the canonical
    `recommendedVideos`-style dict `ingest_videos` expects.

    Carries the full card metadata (duration, author id, avatar, the human
    "x ago" string) so the recommender can hand grids ready-to-render cards and
    the frontend never has to do a per-video /streams round-trip just to paint
    a thumbnail."""
    uploaded = item.get("uploaded")
    return {
        "videoId": _parse_video_id(item.get("url")),
        "title": item.get("title") or "",
        "author": item.get("uploaderName") or "",
        "authorId": _parse_channel_id(item.get("uploaderUrl")),
        "description": item.get("shortDescription") or "",
        "viewCount": item.get("views"),
        "lengthSeconds": item.get("duration"),
        "avatar": item.get("uploaderAvatar") or "",
        "publishedText": item.get("uploadedDate") or "",
        "published": int(uploaded // 1000) if isinstance(uploaded, int) and uploaded > 0 else None,
    }


def _parse_channel_id(url: str | None) -> str:
    """Pull a `UC…`/`@handle` channel id from a Piped `/channel/<id>` url."""
    if not url:
        return ""
    m = re.search(r"/channel/([\w-]+)", url) or re.search(r"(@[\w.-]+)", url)
    return m.group(1) if m else ""


async def get_trending(limit: int = 20) -> list[str]:
    base = await piped_url()
    async with httpx.AsyncClient(timeout=10.0) as client:
        r = await client.get(f"{base}/trending", params={"region": "US"})
        r.raise_for_status()
        items = r.json()
    ids = [_parse_video_id(v.get("url")) for v in items]
    return [vid for vid in ids if vid][:limit]


async def search_videos(query: str, limit: int = 30) -> list[dict]:
    """Videos matching a free-text query from Piped search, as candidate dicts.

    Used to replenish a chip feed on demand: the related-video corpus is finite,
    so a tag filter dead-ends quickly; searching the tag term grows the pool with
    fresh, on-topic videos. Channel/playlist rows are dropped (streams only).
    """
    base = await piped_url()
    async with httpx.AsyncClient(timeout=15.0) as client:
        r = await client.get(f"{base}/search", params={"q": query, "filter": "videos"})
        r.raise_for_status()
        items = r.json().get("items") or []
    cards = [
        _to_card(it)
        for it in items
        if (it.get("type") or "stream") == "stream"
    ]
    return [c for c in cards if c["videoId"]][:limit]


async def get_recommended(video_id: str) -> list[dict]:
    """A watched video's related videos, as candidate dicts.

    Piped returns the real related-video graph in `/streams/{id}.relatedStreams`;
    each entry already carries title/author/views, enough to embed as a candidate.
    Channel/playlist rows in the related list are dropped (streams only).
    """
    base = await piped_url()
    async with httpx.AsyncClient(timeout=15.0) as client:
        r = await client.get(f"{base}/streams/{video_id}")
        r.raise_for_status()
        related = r.json().get("relatedStreams") or []
    cards = [
        _to_card(it)
        for it in related
        if (it.get("type") or "stream") == "stream"
    ]
    return [c for c in cards if c["videoId"]]


async def get_channel_videos(channel_id: str, limit: int = 30) -> list[dict]:
    """A channel's recent uploads as candidate dicts, from Piped `/channel/{id}`.

    Backs channel-affinity: a favourite creator's latest videos are pulled in so
    the corpus stays stocked with their content and the engine can surface more
    of them. Channel/playlist rows are dropped (streams only)."""
    if not channel_id:
        return []
    base = await piped_url()
    async with httpx.AsyncClient(timeout=15.0) as client:
        r = await client.get(f"{base}/channel/{channel_id}")
        r.raise_for_status()
        data = r.json()
        items = data.get("relatedStreams") or []
    # Every card here is this one channel. Piped's channel relatedStreams omit
    # uploaderAvatar (unlike /streams and /search), so cards would render avatar-
    # less; the channel's own avatar is on the payload itself, so stamp it on.
    channel_avatar = data.get("avatarUrl") or ""
    cards = [
        _to_card(it)
        for it in items
        if (it.get("type") or "stream") == "stream"
    ]
    for c in cards:
        if not c.get("avatar"):
            c["avatar"] = channel_avatar
    return [c for c in cards if c["videoId"]][:limit]


def _shorts_card(item: dict, channel_avatar: str = "", channel_name: str = "") -> dict:
    """A Piped shorts-tab stream item → a minimal render-ready shorts card.

    Shorts come from a channel's `shorts` tab, where NewPipe marks each item
    `isShort` (isShortFormContent) — the same SHORTS signal YouTube itself uses,
    so this is authoritative rather than a duration guess. Piped reports
    duration as -1 for shorts, so no length is carried (callers must not show
    one). The thumbnail is passed through so a vertical card can render it.

    Shorts-tab items carry an empty `uploaderName`/`uploaderAvatar`, so the
    channel's own name + avatar (resolved once from /channel/{id}) are stamped
    on as a fallback — otherwise every shorts card renders avatar-less."""
    return {
        "videoId": _parse_video_id(item.get("url")),
        "title": item.get("title") or "",
        "author": item.get("uploaderName") or channel_name or "",
        "authorId": _parse_channel_id(item.get("uploaderUrl")),
        "avatar": item.get("uploaderAvatar") or channel_avatar or "",
        "thumbnail": item.get("thumbnail") or "",
        "views": item.get("views"),
    }


# The Shorts shelf fans out across several channels concurrently and waits for
# all of them, so one slow channel would drag the whole aggregate up toward the
# default 15s timeout. A tight per-channel budget drops stragglers fast (they're
# skipped, not fatal) so the shelf resolves in well under a second once warm.
SHORTS_FETCH_TIMEOUT = 4.0


async def get_channel_shorts(channel_id: str, limit: int = 12) -> list[dict]:
    """A channel's Shorts as render-ready cards, via Piped's channel `shorts` tab.

    Two hops: GET /channel/{id} to find the shorts tab's opaque `data` token,
    then GET /channels/tabs?data=… for the shorts themselves. Only items Piped
    marks `isShort` are kept. Returns [] when the channel has no shorts tab."""
    if not channel_id:
        return []
    base = await piped_url()
    async with httpx.AsyncClient(timeout=SHORTS_FETCH_TIMEOUT) as client:
        r = await client.get(f"{base}/channel/{channel_id}")
        r.raise_for_status()
        chan = r.json()
        channel_avatar = chan.get("avatarUrl") or ""
        channel_name = chan.get("name") or ""
        tabs = chan.get("tabs") or []
        token = next(
            (t.get("data") for t in tabs if (t.get("name") or "").lower() == "shorts"),
            None,
        )
        if not token:
            return []
        r2 = await client.get(f"{base}/channels/tabs", params={"data": token})
        r2.raise_for_status()
        items = r2.json().get("content") or []
    cards = [
        _shorts_card(it, channel_avatar, channel_name)
        for it in items
        if it.get("isShort")
    ]
    return [c for c in cards if c["videoId"]][:limit]


async def get_shorts_for_channels(
    channel_ids: list[str], limit: int = 24, per_channel: int = 8
) -> list[dict]:
    """Shorts aggregated across several channels, round-robin interleaved so the
    shelf isn't dominated by one creator. Channels are fetched concurrently and
    any that fail (no shorts tab, timeout) are simply skipped."""
    ids = [c for c in channel_ids if c][:14]
    if not ids:
        return []
    results = await asyncio.gather(
        *(get_channel_shorts(c, per_channel) for c in ids),
        return_exceptions=True,
    )
    # Keep each result list paired with the channel id it was fetched from, so we
    # can stamp `channelId` onto every card — shorts-tab items frequently carry an
    # empty uploaderUrl, so the source channel is the reliable id.
    lists = [(ids[i], r) for i, r in enumerate(results) if isinstance(r, list)]
    out: list[dict] = []
    seen: set[str] = set()
    for i in range(per_channel):
        for src_cid, lst in lists:
            if i < len(lst) and lst[i]["videoId"] not in seen:
                seen.add(lst[i]["videoId"])
                out.append({**lst[i], "channelId": lst[i].get("authorId") or src_cid})
                if len(out) >= limit:
                    return out
    return out


async def get_video_card(video_id: str) -> dict:
    """Full card metadata for one video from /streams, used to backfill corpus
    points ingested before card fields were stored. Shape mirrors the card keys
    of `_to_card`: {title, author, authorId, lengthSeconds, avatar,
    publishedText, views, published}."""
    base = await piped_url()
    async with httpx.AsyncClient(timeout=15.0) as client:
        r = await client.get(f"{base}/streams/{video_id}")
        r.raise_for_status()
        d = r.json()
    uploaded = d.get("uploaded")
    return {
        "title": d.get("title") or "",
        "author": d.get("uploader") or "",
        "authorId": _parse_channel_id(d.get("uploaderUrl")),
        "lengthSeconds": d.get("duration"),
        "avatar": d.get("uploaderAvatar") or "",
        "publishedText": d.get("uploadDate") or "",
        "views": d.get("views"),
        "published": int(uploaded // 1000) if isinstance(uploaded, int) and uploaded > 0 else None,
    }


async def get_channel_avatar(channel_id: str) -> str:
    """The channel's own avatar URL from Piped /channel/{id}.

    Used as a fallback when a video's /streams lookup fails (the video was
    deleted or is unavailable, so it 500s) but the channel still exists — the
    card can then still show the creator's avatar instead of bare initials."""
    if not channel_id:
        return ""
    base = await piped_url()
    async with httpx.AsyncClient(timeout=15.0) as client:
        r = await client.get(f"{base}/channel/{channel_id}")
        r.raise_for_status()
        return r.json().get("avatarUrl") or ""


def _is_vertical(data: dict) -> bool:
    """True when the video's frame is taller than it is wide — the reliable
    Shorts signal. YouTube serves Shorts portrait (e.g. 1080x1920) and regular
    uploads landscape, so aspect ratio catches vertical clips that slip past the
    duration/`isShort` heuristics (e.g. a vertical video running over a minute).
    Reads the largest videoStream that carries real dimensions; some streams
    report 0x0 (HLS/storyboard) and are ignored."""
    best_area = 0
    vertical = False
    for s in data.get("videoStreams") or []:
        w, h = s.get("width") or 0, s.get("height") or 0
        if w > 0 and h > 0 and w * h > best_area:
            best_area = w * h
            vertical = h > w
    return vertical


async def get_video_meta(video_id: str) -> dict:
    """Enrichment metadata for the tag system: upload time, creator tags and
    category (genre), the view count, plus whether the frame is vertical (Short).
    Returned shape:
        {published, keywords, genre, views, is_short}
    """
    base = await piped_url()
    async with httpx.AsyncClient(timeout=15.0) as client:
        r = await client.get(f"{base}/streams/{video_id}")
        r.raise_for_status()
        data = r.json()
    uploaded = data.get("uploaded")
    return {
        "published": int(uploaded // 1000) if isinstance(uploaded, int) and uploaded > 0 else None,
        "keywords": data.get("tags") or [],
        "genre": data.get("category"),
        "views": data.get("views"),
        "is_short": _is_vertical(data),
    }
