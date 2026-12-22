import os
import uuid
from qdrant_client import AsyncQdrantClient
from qdrant_client.models import (
    Distance,
    FieldCondition,
    Filter,
    IsEmptyCondition,
    MatchAny,
    MatchValue,
    PayloadField,
    PointStruct,
    VectorParams,
)

COLLECTION = os.environ.get("QDRANT_COLLECTION", "videos")
VECTOR_SIZE = 384  # all-MiniLM-L6-v2

_client: AsyncQdrantClient | None = None


def _client_instance() -> AsyncQdrantClient:
    global _client
    if _client is None:
        _client = AsyncQdrantClient(url=os.environ["QDRANT_URL"])
    return _client


def _video_uuid(video_id: str) -> str:
    """Deterministic UUID from a YouTube video ID."""
    return str(uuid.uuid5(uuid.NAMESPACE_URL, f"viewr:{video_id}"))


# Card-metadata payload keys (everything a grid needs to render without a
# per-video /streams call). Stored alongside the vector at ingest; read back in
# bulk by `cards_for_videos`.
CARD_KEYS = ("title", "author_id", "length", "avatar", "published_text")


def _payload(video_id: str, channel: str, published=None, views=None, tags=None, card=None) -> dict:
    """Build a point payload, omitting metadata fields that are unknown so the
    store doesn't fill up with nulls. `published`/`views`/`tags` ride along when
    the source provides them and are otherwise back-filled later by enrichment.
    `card` carries the render-ready grid metadata (CARD_KEYS)."""
    payload = {"video_id": video_id, "channel": channel}
    if published is not None:
        payload["published"] = published
    if views is not None:
        payload["views"] = views
    if tags is not None:
        payload["tags"] = tags
    if card:
        for k in CARD_KEYS:
            v = card.get(k)
            if v is not None and v != "":
                payload[k] = v
    return payload


async def ensure_collection() -> None:
    client = _client_instance()
    if not await client.collection_exists(COLLECTION):
        await client.create_collection(
            collection_name=COLLECTION,
            vectors_config=VectorParams(size=VECTOR_SIZE, distance=Distance.COSINE),
        )


async def collection_count() -> int:
    """Number of candidate videos currently in the store."""
    res = await _client_instance().count(collection_name=COLLECTION, exact=True)
    return res.count


async def upsert_video(
    video_id: str, vector: list[float], channel: str, published=None, views=None
) -> None:
    await _client_instance().upsert(
        collection_name=COLLECTION,
        points=[
            PointStruct(
                id=_video_uuid(video_id),
                vector=vector,
                payload=_payload(video_id, channel, published, views),
            )
        ],
    )


async def upsert_candidates(items: list[dict]) -> None:
    """Batch-upsert candidate videos. Each item: {video_id, vector, channel}
    and optionally {published, views, card}."""
    if not items:
        return
    await _client_instance().upsert(
        collection_name=COLLECTION,
        points=[
            PointStruct(
                id=_video_uuid(it["video_id"]),
                vector=it["vector"],
                payload=_payload(
                    it["video_id"],
                    it["channel"],
                    it.get("published"),
                    it.get("views"),
                    tags=it.get("tags"),
                    card=it.get("card"),
                ),
            )
            for it in items
        ],
    )


async def existing_ids(video_ids: list[str]) -> set[str]:
    """Return the subset of video_ids already present in the store, so callers
    can skip re-embedding videos that are already candidates."""
    if not video_ids:
        return set()
    uuid_to_vid = {_video_uuid(v): v for v in video_ids}
    points = await _client_instance().retrieve(
        collection_name=COLLECTION,
        ids=list(uuid_to_vid.keys()),
        with_payload=False,
        with_vectors=False,
    )
    return {uuid_to_vid[str(p.id)] for p in points if str(p.id) in uuid_to_vid}


async def get_vector(video_id: str) -> list[float] | None:
    """Return a stored video's embedding, or None if it isn't in the corpus.

    Used to seed watch-page "up next" retrieval off the video being viewed, so
    suggestions stay relevant to the current video rather than the profile's
    whole history."""
    points = await _client_instance().retrieve(
        collection_name=COLLECTION,
        ids=[_video_uuid(video_id)],
        with_payload=False,
        with_vectors=True,
    )
    if not points:
        return None
    vec = points[0].vector
    return list(vec) if vec is not None else None


async def vectors_for_videos(video_ids: list[str]) -> dict[str, list[float]]:
    """Map each known video id to its stored embedding. Lets callers re-cluster a
    profile's watch history off the vectors already in the store instead of
    re-embedding — used by the "Your data" interest breakdown."""
    if not video_ids:
        return {}
    uuid_to_vid = {_video_uuid(v): v for v in video_ids}
    points = await _client_instance().retrieve(
        collection_name=COLLECTION,
        ids=list(uuid_to_vid.keys()),
        with_payload=False,
        with_vectors=True,
    )
    out: dict[str, list[float]] = {}
    for p in points:
        vid = uuid_to_vid.get(str(p.id))
        if vid is not None and p.vector is not None:
            out[vid] = list(p.vector)
    return out


async def videos_by_channels(
    channels: list[str], exclude_video_ids: list[str], limit: int
) -> list[dict]:
    """Corpus videos from any of `channels`, newest first, excluding ids already
    seen. Backs the favourite-channel reserved slice: it surfaces a watched
    creator's other videos already in the store, with no per-request HTTP."""
    if not channels:
        return []
    must = [FieldCondition(key="channel", match=MatchAny(any=channels))]
    must_not = [FieldCondition(key="is_short", match=MatchValue(value=True))]
    if exclude_video_ids:
        must_not.append(FieldCondition(key="video_id", match=MatchAny(any=exclude_video_ids)))
    points, _ = await _client_instance().scroll(
        collection_name=COLLECTION,
        scroll_filter=Filter(must=must, must_not=must_not),
        limit=max(limit * 4, limit),
        with_payload=True,
        with_vectors=False,
    )
    rows = [
        {
            "video_id": p.payload["video_id"],
            "channel": p.payload.get("channel", ""),
            "published": p.payload.get("published"),
        }
        for p in points
        if p.payload and p.payload.get("video_id")
    ]
    # Newest first so the slice feels like "recent uploads from this creator";
    # unknown publish dates sort last.
    rows.sort(key=lambda r: (r["published"] is not None, r["published"] or 0), reverse=True)
    return rows[:limit]


async def set_tags(
    video_id: str, tags: list[str], published=None, views=None, is_short=None
) -> None:
    """Patch enrichment results onto an existing point without touching its
    vector. Writes `tags` plus an `enriched` marker so the enrichment scan treats
    the point as done and doesn't re-fetch it — the marker (not the tag list) is
    what flags completion, because a video can legitimately resolve to *zero*
    canonical tags and Qdrant treats an empty array as still-empty.
    `published`/`views`/`is_short` are folded in when enrichment surfaced them;
    `is_short` lets the feed exclude vertical clips that masquerade as videos."""
    payload: dict = {"tags": tags, "enriched": True}
    if published is not None:
        payload["published"] = published
    if views is not None:
        payload["views"] = views
    if is_short is not None:
        payload["is_short"] = is_short
    await _client_instance().set_payload(
        collection_name=COLLECTION,
        payload=payload,
        points=[_video_uuid(video_id)],
    )


async def scroll_untagged(limit: int) -> list[str]:
    """Video ids of candidates that haven't been tag-enriched yet (no `enriched`
    marker). Drives the background enrichment loop. Keys off `enriched` rather
    than `tags` so videos that resolve to zero canonical tags count as done
    instead of being re-fetched forever."""
    points, _ = await _client_instance().scroll(
        collection_name=COLLECTION,
        scroll_filter=Filter(
            must=[IsEmptyCondition(is_empty=PayloadField(key="enriched"))]
        ),
        limit=limit,
        with_payload=True,
        with_vectors=False,
    )
    return [p.payload["video_id"] for p in points if p.payload and p.payload.get("video_id")]


async def tags_for_videos(video_ids: list[str]) -> dict[str, list[str]]:
    """Map each known video id to its stored tags (empty list if untagged).
    Used to derive a profile's history-based soft-boost / personalised chips."""
    if not video_ids:
        return {}
    uuid_to_vid = {_video_uuid(v): v for v in video_ids}
    points = await _client_instance().retrieve(
        collection_name=COLLECTION,
        ids=list(uuid_to_vid.keys()),
        with_payload=True,
        with_vectors=False,
    )
    out: dict[str, list[str]] = {}
    for p in points:
        vid = uuid_to_vid.get(str(p.id))
        if vid is not None and p.payload:
            out[vid] = p.payload.get("tags") or []
    return out


async def cards_for_videos(video_ids: list[str]) -> dict[str, dict]:
    """Map each video id to its stored render-ready card metadata, for the ids
    that have it. Cards: {title, author, authorId, lengthSeconds, avatar,
    publishedText, views, published}. Ids missing a title are omitted, so the
    caller falls back to a per-video fetch only for the not-yet-filled minority."""
    if not video_ids:
        return {}
    uuid_to_vid = {_video_uuid(v): v for v in video_ids}
    points = await _client_instance().retrieve(
        collection_name=COLLECTION,
        ids=list(uuid_to_vid.keys()),
        with_payload=True,
        with_vectors=False,
    )
    out: dict[str, dict] = {}
    for p in points:
        vid = uuid_to_vid.get(str(p.id))
        pl = p.payload or {}
        if vid is None or not pl.get("title"):
            continue
        out[vid] = {
            "videoId": vid,
            "title": pl.get("title", ""),
            "author": pl.get("channel", ""),
            "authorId": pl.get("author_id", ""),
            "lengthSeconds": pl.get("length"),
            "avatar": pl.get("avatar", ""),
            "publishedText": pl.get("published_text", ""),
            "views": pl.get("views"),
            "published": pl.get("published"),
        }
    return out


async def scroll_missing_cards(limit: int) -> list[str]:
    """Video ids of candidates with no stored card title yet (ingested before
    card metadata existed). Drives the one-time card backfill."""
    points, _ = await _client_instance().scroll(
        collection_name=COLLECTION,
        scroll_filter=Filter(must=[IsEmptyCondition(is_empty=PayloadField(key="title"))]),
        limit=limit,
        with_payload=True,
        with_vectors=False,
    )
    return [p.payload["video_id"] for p in points if p.payload and p.payload.get("video_id")]


async def scroll_missing_avatars(limit: int, offset=None):
    """`{video_id, author_id}` rows for candidates that have a card title but no
    avatar, paired with the next scroll offset. These were ingested from a source
    that omitted `uploaderAvatar` (notably channel `relatedStreams`), so they
    render avatar-less even though the rest of the card is present. The backfill
    re-resolves the avatar via /streams, falling back to the channel avatar
    (hence `author_id`) when the video itself is dead.

    Paginated via the returned offset rather than the self-draining filter trick
    `scroll_missing_cards` uses, because a backfill can't *guarantee* every point
    gets an avatar (a dead video with no resolvable channel stays empty), so
    keying the loop's termination off the filter emptying could spin forever;
    walking by offset visits each point once and then stops."""
    points, next_offset = await _client_instance().scroll(
        collection_name=COLLECTION,
        scroll_filter=Filter(
            must=[IsEmptyCondition(is_empty=PayloadField(key="avatar"))],
            must_not=[IsEmptyCondition(is_empty=PayloadField(key="title"))],
        ),
        limit=limit,
        offset=offset,
        with_payload=True,
        with_vectors=False,
    )
    rows = [
        {"video_id": p.payload["video_id"], "author_id": p.payload.get("author_id", "")}
        for p in points
        if p.payload and p.payload.get("video_id")
    ]
    return rows, next_offset


async def scroll_missing_is_short(limit: int, offset=None):
    """Video ids for corpus points that have no `is_short` flag yet, paired with
    the next scroll offset. Drives the one-time aspect-ratio backfill so videos
    ingested before Shorts detection get classified. Walked by offset (not a
    self-draining filter) so it terminates even if a point's /streams lookup
    fails and the flag never lands."""
    points, next_offset = await _client_instance().scroll(
        collection_name=COLLECTION,
        scroll_filter=Filter(must=[IsEmptyCondition(is_empty=PayloadField(key="is_short"))]),
        limit=limit,
        offset=offset,
        with_payload=True,
        with_vectors=False,
    )
    ids = [p.payload["video_id"] for p in points if p.payload and p.payload.get("video_id")]
    return ids, next_offset


async def set_card(video_id: str, card: dict) -> None:
    """Patch render-ready card metadata onto an existing point without touching
    its vector. Used by the backfill to fill points ingested before card fields."""
    payload: dict = {}
    mapping = {
        "title": card.get("title"),
        "author_id": card.get("authorId"),
        "length": card.get("lengthSeconds"),
        "avatar": card.get("avatar"),
        "published_text": card.get("publishedText"),
        "published": card.get("published"),
        "views": card.get("views"),
        "channel": card.get("author"),
    }
    for k, v in mapping.items():
        if v is not None and v != "":
            payload[k] = v
    if not payload:
        return
    await _client_instance().set_payload(
        collection_name=COLLECTION,
        payload=payload,
        points=[_video_uuid(video_id)],
    )


async def search_similar(
    vector: list[float],
    limit: int,
    exclude_video_ids: list[str],
    exclude_channels: list[str],
    require_tags: list[str] | None = None,
) -> list[dict]:
    """Nearest neighbours as dicts: {video_id, channel, published, views, tags, score}.

    `require_tags` is the hard chip filter: when set, only candidates carrying at
    least one of those tags are returned (untagged candidates are excluded)."""
    # Vertical clips (Shorts) live in the same corpus but must never surface as
    # regular video recs — the Shorts shelf sources them separately. Points
    # predating enrichment have no is_short field and so are not excluded.
    must_not = [FieldCondition(key="is_short", match=MatchValue(value=True))]
    if exclude_video_ids:
        must_not.append(FieldCondition(key="video_id", match=MatchAny(any=exclude_video_ids)))
    if exclude_channels:
        must_not.append(FieldCondition(key="channel", match=MatchAny(any=exclude_channels)))

    must = []
    if require_tags:
        must.append(FieldCondition(key="tags", match=MatchAny(any=require_tags)))

    query_filter = Filter(must=must or None, must_not=must_not or None) if (must or must_not) else None

    response = await _client_instance().query_points(
        collection_name=COLLECTION,
        query=vector,
        limit=limit,
        query_filter=query_filter,
    )
    # Return the similarity score and the payload fields the re-ranker needs,
    # not just the id — downstream phases (freshness, dedup, tags) score over
    # these. Callers that only want ids read `["video_id"]`.
    return [
        {
            "video_id": r.payload["video_id"],
            "channel": r.payload.get("channel", ""),
            "published": r.payload.get("published"),
            "views": r.payload.get("views"),
            "tags": r.payload.get("tags") or [],
            "score": r.score,
        }
        for r in response.points
    ]
