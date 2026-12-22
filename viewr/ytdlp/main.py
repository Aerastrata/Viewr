"""Viewr yt-dlp backend.

A small HTTP service that wraps yt-dlp and returns Viewr's *normalized* JSON
shapes (the same `Video` / `PlaylistDetail` / `SearchResult` contract the Next.js
frontend already produces from Piped — see viewr/frontend/lib/types.ts). It runs
as a sibling backend to Piped so the frontend's ProviderRouter can fall back to
it (or prefer it) per operation.

Phase 1 covers metadata only: playlists, channel videos, and search. Video
*streams* stay on the Piped pipeline for now (Phase 2). yt-dlp extraction is
blocking, so endpoints are plain `def` — FastAPI runs them in a threadpool.
"""
from __future__ import annotations

import os
import struct
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from typing import Any, Callable, Optional
from urllib.parse import urlparse

from fastapi import FastAPI, HTTPException, Query
from yt_dlp import YoutubeDL
from yt_dlp.utils import DownloadError

# piped-proxy re-fetches googlevideo URLs with the server's (extracting) IP so
# IP-bound stream URLs play on-device. yt-dlp's URLs are extracted from THIS
# service's egress, which shares the docker host's egress with piped-proxy, so
# the proxy can serve them. We format URLs into piped-proxy's shape; the frontend
# then rewrites `piped-proxy/videoplayback` → `/api/videoplayback` (proxyStreamUrl).
PROXY_BASE = os.environ.get("PIPED_PROXY_URL", "http://piped-proxy:8080")

# Optional yt-dlp PO-token provider plugin (bgutil-ytdlp-pot-provider) and the
# HTTP server it talks to; see the yt-dlp PO Token Guide.
_BGUTIL_BASE = os.environ.get("BGUTIL_POT_URL", "http://viewr-bgutil-pot:4416")


def _youtube_args(**extra: Any) -> dict[str, Any]:
    """yt-dlp extractor_args plus the PO-token provider base URL (its own
    `youtubepot-bgutilhttp` extractor key in current yt-dlp)."""
    return {
        "youtube": {**extra},
        "youtubepot-bgutilhttp": {"base_url": [_BGUTIL_BASE]},
    }

app = FastAPI(title="Viewr yt-dlp backend")

# ── Tiny in-process TTL cache ────────────────────────────────────────────────
# Extraction is the slow part (~1-3s); a short TTL makes repeat opens instant and
# avoids duplicate upstream requests. Keyed by (op, arg).
_CACHE: dict[str, tuple[float, Any]] = {}
_TTL_SECONDS = 300


def _cached(key: str, producer: Callable[[], Any]) -> Any:
    now = time.time()
    hit = _CACHE.get(key)
    if hit and hit[0] > now:
        return hit[1]
    value = producer()
    _CACHE[key] = (now + _TTL_SECONDS, value)
    return value


# ── yt-dlp helpers ───────────────────────────────────────────────────────────
# `extract_flat` avoids resolving every entry's full page — it returns the
# lightweight list entries YouTube already hands back (id/title/duration/etc.),
# which is exactly what a playlist/search/channel listing needs.
_FLAT_OPTS = {
    "extract_flat": "in_playlist",
    "skip_download": True,
    "quiet": True,
    "no_warnings": True,
    "ignoreerrors": True,
    "extractor_args": {"youtubetab": {"approximate_date": ["timestamp"]}},
}


# Optional Netscape cookies file, passed to yt-dlp as `cookiefile` when present.
_COOKIES_FILE = os.environ.get("YTDLP_COOKIES", "/app/cookies/cookies.txt")

# Alternate player clients to retry with when an extraction fails because the
# source asks for sign-in. Configurable; empty disables the retry.
_FALLBACK_CLIENTS = [
    c.strip() for c in os.environ.get("YTDLP_FALLBACK_CLIENTS", "web_embedded").split(",") if c.strip()
]
_RETRY_MARKERS = ("sign in to confirm", "login_required")


def _with_cookies(opts: dict[str, Any]) -> dict[str, Any]:
    if os.path.isfile(_COOKIES_FILE):
        return {**opts, "cookiefile": _COOKIES_FILE}
    return opts


def _run(url: str, opts: dict[str, Any]) -> Optional[dict[str, Any]]:
    with YoutubeDL(opts) as ydl:
        return ydl.extract_info(url, download=False)


def _extract(url: str, opts: dict[str, Any]) -> dict[str, Any]:
    opts = _with_cookies(opts)
    try:
        info = _run(url, opts)
    except DownloadError as e:
        msg = str(e).lower()
        ea = opts.get("extractor_args") or {}
        # Only player (video/comments) extractions carry a `youtube` arg block; the
        # flat tab/search listings don't hit the player API, so never retry those.
        if "youtube" not in ea or not _FALLBACK_CLIENTS or not any(m in msg for m in _RETRY_MARKERS):
            raise
        retry = {
            **opts,
            "extractor_args": {**ea, "youtube": {**ea["youtube"], "player_client": _FALLBACK_CLIENTS}},
        }
        info = _run(url, retry)
    if info is None:
        raise HTTPException(status_code=502, detail="extraction returned nothing")
    return info


def _thumbnails(video_id: str) -> list[dict[str, Any]]:
    """Standard i.ytimg thumbnails for a video id, in the same `?host=i.ytimg.com`
    form Piped emits. Both Viewr clients key on that query param to route the
    thumbnail through the server /api/image proxy, which falls back maxres→hq when
    a video has no maxresdefault — so leading with maxres is safe."""
    if not video_id:
        return []
    base = f"https://i.ytimg.com/vi/{video_id}"
    return [
        {"quality": "maxresdefault", "url": f"{base}/maxresdefault.jpg?host=i.ytimg.com", "width": 1280, "height": 720},
        {"quality": "medium", "url": f"{base}/mqdefault.jpg?host=i.ytimg.com", "width": 320, "height": 180},
    ]


def _channel_thumbs(entry: dict[str, Any]) -> list[dict[str, Any]]:
    thumbs = entry.get("thumbnails") or []
    out = []
    for t in thumbs:
        if t.get("url"):
            out.append({"quality": "high", "url": t["url"], "width": t.get("width", 0), "height": t.get("height", 0)})
    return out


def _map_video(entry: dict[str, Any], *, playlist_author: str = "", playlist_author_id: str = "") -> dict[str, Any]:
    """A flat yt-dlp entry → normalized `Video` (viewr/frontend/lib/types.ts)."""
    vid = entry.get("id") or ""
    author = entry.get("uploader") or entry.get("channel") or playlist_author or ""
    author_id = entry.get("channel_id") or entry.get("uploader_id") or playlist_author_id or ""
    duration = entry.get("duration")
    ts = entry.get("timestamp")
    return {
        "videoId": vid,
        "title": entry.get("title") or "",
        "author": author,
        "authorId": author_id,
        "authorUrl": f"/channel/{author_id}" if author_id else "",
        "videoThumbnails": _thumbnails(vid),
        "description": entry.get("description") or "",
        "descriptionHtml": "",
        "lengthSeconds": int(duration) if isinstance(duration, (int, float)) else 0,
        "viewCount": int(entry.get("view_count") or 0),
        "published": int(ts) if isinstance(ts, (int, float)) else 0,
        "publishedText": entry.get("upload_date") or "",
        "isUpcoming": entry.get("live_status") == "is_upcoming",
        "liveNow": entry.get("live_status") == "is_live",
        # yt-dlp flags Shorts via the url path or aspect; not reliably present in
        # flat entries, so leave unset (callers treat missing as not-a-short).
    }


def _entries(info: dict[str, Any]) -> list[dict[str, Any]]:
    return [e for e in (info.get("entries") or []) if e]


# ── Stream resolution (Phase 2) ──────────────────────────────────────────────
# Full extract (not flat) — resolves signed/deciphered format URLs.
_VIDEO_OPTS = {
    "skip_download": True,
    "quiet": True,
    "no_warnings": True,
    "extractor_args": _youtube_args(),
}


def _proxy_stream_url(google_url: str) -> str:
    """Rewrite a googlevideo URL into piped-proxy's shape so it's IP-unlocked and
    range-seekable for the on-device player."""
    u = urlparse(google_url)
    query = u.query + ("&" if u.query else "") + f"host={u.hostname}"
    return f"{PROXY_BASE}{u.path}?{query}"


def _mp4_ranges(url: str) -> Optional[tuple[str, str]]:
    """Derive DASH init/index byte ranges from an fMP4's box layout
    (ftyp → moov(init) → sidx(index) → segments). Only box headers are needed, so
    a small range fetch from the original (IP-bound) URL suffices."""
    try:
        req = urllib.request.Request(url, headers={"Range": "bytes=0-262143"})
        data = urllib.request.urlopen(req, timeout=15).read()
    except Exception:
        return None
    off = 0
    moov = sidx = None
    while off + 8 <= len(data):
        size = struct.unpack(">I", data[off : off + 4])[0]
        typ = data[off + 4 : off + 8]
        if size == 1 and off + 16 <= len(data):
            size = struct.unpack(">Q", data[off + 8 : off + 16])[0]
        if size < 8:
            break
        if typ == b"moov":
            moov = (off, size)
        elif typ == b"sidx":
            sidx = (off, size)
            break
        elif typ in (b"moof", b"mdat"):
            break
        off += size
    if not (moov and sidx):
        return None
    init_end = sidx[0] - 1  # ftyp + moov
    return f"0-{init_end}", f"{sidx[0]}-{sidx[0] + sidx[1] - 1}"


def _mime_and_codec(fmt: dict[str, Any]) -> tuple[str, str, bool]:
    is_video = fmt.get("vcodec", "none") != "none"
    codec = fmt.get("vcodec") if is_video else fmt.get("acodec")
    ext = fmt.get("ext", "mp4")
    container = "mp4" if ext in ("mp4", "m4a") else ext
    mime = f'{"video" if is_video else "audio"}/{container}'
    return f'{mime}; codecs="{codec}"', codec or "", is_video


def _map_adaptive(fmt: dict[str, Any]) -> Optional[dict[str, Any]]:
    ranges = _mp4_ranges(fmt["url"])
    if not ranges:
        return None
    init, index = ranges
    typ, codec, is_video = _mime_and_codec(fmt)
    w = fmt.get("width") or 0
    h = fmt.get("height") or 0
    fid = str(fmt.get("format_id") or "")
    clen = fmt.get("filesize") or fmt.get("filesize_approx")
    return {
        "url": _proxy_stream_url(fmt["url"]),
        "itag": int(fid) if fid.isdigit() else 0,
        "type": typ,
        "quality": fmt.get("format_note", ""),
        "qualityLabel": f"{h}p" if h else "",
        "bitrate": int((fmt.get("tbr") or 0) * 1000),
        "init": init,
        "index": index,
        "clen": str(clen) if clen else "",
        "fps": fmt.get("fps"),
        "resolution": fmt.get("resolution"),
        "size": f"{w}x{h}" if is_video else None,
        "container": fmt.get("ext"),
        "encoding": codec,
    }


# DASH-manifest formats must be plain byte-range fMP4 (protocol `https`), NOT the
# HLS variants YouTube also exposes. yt-dlp (2026.8+) surfaces BOTH per height:
# fMP4 DASH (itags 134-137, `https`) and HLS (itags 229-270, `m3u8_native`). The
# HLS ones often win a naive tbr pick, but _map_adaptive can't parse an HLS URL as
# fMP4 (no ftyp/moov/sidx) so every video got dropped → audio-only playback. Keep
# only the DASH formats here.
def _is_dash(f: dict[str, Any]) -> bool:
    return (f.get("protocol") or "") in ("https", "http", "http_dash_segments")


def _is_original_audio(f: dict[str, Any]) -> bool:
    """The source-language audio track. YouTube auto-dubs many videos and exposes
    one audio track per language; yt-dlp tags the source track in format_note
    ("… original (default) …") and gives it language_preference > 0. Without
    preferring it, max-by-bitrate grabs whichever dub sorts first (e.g. Bangla),
    so an English video plays back dubbed."""
    if "original" in (f.get("format_note") or "").lower():
        return True
    return (f.get("language_preference") or 0) > 0


def _pick_stream_formats(info: dict[str, Any]) -> tuple[list[dict[str, Any]], Optional[dict[str, Any]], Optional[dict[str, Any]]]:
    """Best H.264 (avc1) video-only per height + best AAC (m4a) audio + a
    progressive muxed fallback. H.264/AAC keeps ExoPlayer + media_kit happy."""
    fmts = info.get("formats", [])
    videos: dict[int, dict[str, Any]] = {}
    for f in fmts:
        if not _is_dash(f):
            continue
        if f.get("acodec", "none") != "none" or f.get("vcodec", "none") == "none":
            continue
        if not str(f.get("vcodec", "")).startswith("avc1"):
            continue
        h = f.get("height") or 0
        if h not in (360, 480, 720, 1080):
            continue
        if h not in videos or (f.get("tbr") or 0) > (videos[h].get("tbr") or 0):
            videos[h] = f
    audios = [
        f for f in fmts
        if _is_dash(f) and f.get("vcodec", "none") == "none"
        and f.get("acodec", "none") != "none" and f.get("ext") == "m4a"
    ]
    # Prefer the original-language track (else playback is dubbed); fall back to
    # all tracks for single-audio videos, where none is tagged "original".
    originals = [f for f in audios if _is_original_audio(f)]
    audio = max(originals or audios, key=lambda f: f.get("tbr") or 0, default=None)
    # Progressive = a single plain-HTTPS muxed file. Exclude the m3u8 muxed ladder
    # (same codecs, but its `url` is a playlist, not an mp4) — that goes out as
    # `hlsUrl` instead.
    progs = [
        f for f in fmts
        if f.get("vcodec", "none") != "none" and f.get("acodec", "none") != "none"
        and f.get("protocol") in ("https", "http")
    ]
    prog = max(progs, key=lambda f: f.get("height") or 0, default=None)
    return sorted(videos.values(), key=lambda f: f.get("height") or 0), audio, prog


def _map_progressive(fmt: dict[str, Any]) -> dict[str, Any]:
    typ, codec, _ = _mime_and_codec(fmt)
    h = fmt.get("height") or 0
    return {
        "url": _proxy_stream_url(fmt["url"]),
        "itag": int(str(fmt.get("format_id"))) if str(fmt.get("format_id") or "").isdigit() else 0,
        "type": typ,
        "quality": fmt.get("format_note", ""),
        "qualityLabel": f"{h}p" if h else "",
        "bitrate": int((fmt.get("tbr") or 0) * 1000),
        "size": f"{fmt.get('width') or 0}x{h}",
    }


@app.get("/video/{video_id}")
def video(video_id: str) -> dict[str, Any]:
    def produce() -> dict[str, Any]:
        info = _extract(f"https://www.youtube.com/watch?v={video_id}", _VIDEO_OPTS)
        vids, audio, prog = _pick_stream_formats(info)
        # Parse ranges + proxy URLs in parallel (each is a small range fetch).
        to_map = list(vids) + ([audio] if audio else [])
        # Formats can carry an `available_at` timestamp (yt-dlp's own downloader
        # waits for it too); probing before then fails, so wait once here. The
        # result is cached and the URLs stay valid for hours.
        available_at = max((f.get("available_at") or 0 for f in to_map + ([prog] if prog else [])), default=0)
        wait = available_at - time.time()
        if 0 < wait <= 30:
            time.sleep(wait + 0.25)
        with ThreadPoolExecutor(max_workers=6) as ex:
            mapped = list(ex.map(_map_adaptive, to_map))
        adaptive = [m for m in mapped if m]
        author_id = info.get("channel_id") or info.get("uploader_id") or ""
        # Live: yt-dlp only exposes an HLS ladder (no seekable DASH), so hand the
        # frontend the raw master manifest (manifest.googlevideo.com/…/hls_variant)
        # as `hlsUrl`. The /api/hls route recursively proxies + rewrites its nested
        # playlists/segments (googlevideo is an allowed host); repository.dart plays
        # it via `liveNow && hlsUrl`. VOD with DASH leaves it None (adaptiveFormats).
        # VOD with no usable DASH (some clients only expose the muxed HLS ladder):
        # hand out the HLS master the same way, so playback still gets up to 1080p
        # instead of the 360p progressive.
        is_live = info.get("live_status") == "is_live"
        has_dash_video = any(str(m.get("type", "")).startswith("video/") for m in adaptive)
        hls_url = info.get("manifest_url") if (is_live or not has_dash_video) else None
        if hls_url and "/manifest/hls" not in hls_url:
            hls_url = None
        return {
            "videoId": video_id,
            "hlsUrl": hls_url,
            "title": info.get("title") or "",
            "author": info.get("channel") or info.get("uploader") or "",
            "authorId": author_id,
            "authorUrl": f"/channel/{author_id}" if author_id else "",
            "videoThumbnails": _thumbnails(video_id),
            "description": info.get("description") or "",
            "descriptionHtml": "",
            "lengthSeconds": int(info.get("duration") or 0),
            "viewCount": int(info.get("view_count") or 0),
            "published": int(info.get("timestamp") or 0),
            "publishedText": info.get("upload_date") or "",
            "isUpcoming": info.get("live_status") == "is_upcoming",
            "liveNow": is_live,
            "adaptiveFormats": adaptive,
            "formatStreams": [_map_progressive(prog)] if prog else [],
            "recommendedVideos": [],
            "subCountText": "",
            "likeCount": int(info.get("like_count") or 0),
            "allowRatings": True,
            "rating": 0,
        }

    return _cached(f"video:{video_id}", produce)


# ── Comments ─────────────────────────────────────────────────────────────────
def _avatar_url(url: str) -> str:
    """Append `?host=<cdn>` so the frontend routes the avatar through /api/image →
    piped-proxy (same-origin, no CORS), matching how thumbnails are proxied."""
    if not url:
        return ""
    u = urlparse(url)
    if not u.hostname:
        return url
    sep = "&" if u.query else "?"
    return f"{url}{sep}host={u.hostname}"


def _map_comment(c: dict[str, Any]) -> dict[str, Any]:
    """A yt-dlp comment → Viewr's normalized `Comment` (viewr/frontend/lib/types.ts).
    Crucially carries `author_thumbnail`, which Piped's extractor drops."""
    thumb = c.get("author_thumbnail")
    ts = c.get("timestamp")
    author_id = c.get("author_id") or ""
    return {
        "author": c.get("author") or "",
        "authorThumbnails": [{"url": _avatar_url(thumb)}] if thumb else [],
        "authorId": author_id,
        "content": c.get("text") or "",
        "contentHtml": c.get("text") or "",
        "published": int(ts) if isinstance(ts, (int, float)) else 0,
        "publishedText": c.get("_time_text") or "",
        "likeCount": int(c.get("like_count") or 0),
        "isEdited": False,
        "isPinned": bool(c.get("is_pinned")),
        "isVerified": bool(c.get("author_is_verified")),
        "isOwner": bool(c.get("author_is_uploader")),
        "creatorHearted": bool(c.get("is_favorited")),
        "creatorReplied": False,
        "replyCount": 0,
        "repliesToken": None,
    }


# Fetch up to this many top-level comments in one extraction (cached per video);
# the frontend's growing `limit` just slices deeper into this cached batch.
_COMMENT_CAP = 100


@app.get("/comments/{video_id}")
def comments(video_id: str, limit: int = 20) -> dict[str, Any]:
    def produce() -> dict[str, Any]:
        opts = {
            **_VIDEO_OPTS,
            "getcomments": True,
            # top-level only (max_replies=0) for speed; sorted by top.
            "extractor_args": _youtube_args(
                comment_sort=["top"],
                max_comments=[f"{_COMMENT_CAP},{_COMMENT_CAP},0,0"],
            ),
        }
        info = _extract(f"https://www.youtube.com/watch?v={video_id}", opts)
        raw = [
            c for c in (info.get("comments") or [])
            if c and c.get("parent") in (None, "root")
        ]
        return {
            "all": [_map_comment(c) for c in raw],
            "commentCount": info.get("comment_count"),
        }

    data = _cached(f"comments:{video_id}", produce)
    allc: list[dict[str, Any]] = data["all"]
    return {
        "comments": allc[:limit],
        "commentCount": data["commentCount"],
        "hasMore": len(allc) > limit,
    }


# ── Endpoints ────────────────────────────────────────────────────────────────
@app.get("/health")
def health() -> dict[str, Any]:
    from yt_dlp.version import __version__ as ytdlp_version
    return {"ok": True, "service": "viewr-ytdlp", "ytdlp": ytdlp_version}


@app.get("/playlist/{playlist_id}")
def playlist(playlist_id: str) -> dict[str, Any]:
    def produce() -> dict[str, Any]:
        url = f"https://www.youtube.com/playlist?list={playlist_id}"
        info = _extract(url, _FLAT_OPTS)
        entries = _entries(info)
        author = info.get("uploader") or info.get("channel") or ""
        author_id = info.get("channel_id") or info.get("uploader_id") or ""
        videos = [_map_video(e, playlist_author=author, playlist_author_id=author_id) for e in entries]
        return {
            "title": info.get("title") or "",
            "playlistId": playlist_id,
            "author": author,
            "authorId": author_id,
            "description": info.get("description") or "",
            "videoCount": info.get("playlist_count") or len(videos),
            "videos": videos,
        }

    return _cached(f"playlist:{playlist_id}", produce)


@app.get("/channel/{channel_id}/videos")
def channel_videos(channel_id: str) -> dict[str, Any]:
    def produce() -> dict[str, Any]:
        url = f"https://www.youtube.com/channel/{channel_id}/videos"
        info = _extract(url, _FLAT_OPTS)
        author = info.get("channel") or info.get("uploader") or ""
        author_id = info.get("channel_id") or channel_id
        videos = [_map_video(e, playlist_author=author, playlist_author_id=author_id) for e in _entries(info)]
        return {"videos": videos}

    return _cached(f"channel_videos:{channel_id}", produce)


@app.get("/channel/{channel_id}")
def channel(channel_id: str) -> dict[str, Any]:
    def produce() -> dict[str, Any]:
        url = f"https://www.youtube.com/channel/{channel_id}/about"
        info = _extract(url, {**_FLAT_OPTS, "extract_flat": True})
        return {
            "authorId": info.get("channel_id") or channel_id,
            "author": info.get("channel") or info.get("uploader") or "",
            "authorUrl": f"/channel/{channel_id}",
            "authorThumbnails": _channel_thumbs(info),
            "authorBanners": [],
            "authorVerified": bool(info.get("channel_is_verified")),
            "description": info.get("description") or "",
            "subCount": int(info.get("channel_follower_count") or 0),
            "totalViews": 0,
            "joined": 0,
            "autoGenerated": False,
            "isFamilyFriendly": True,
            "tags": info.get("tags") or [],
        }

    return _cached(f"channel:{channel_id}", produce)


@app.get("/search")
def search(q: str = Query(...), type: str = "video", limit: int = 20) -> list[dict[str, Any]]:
    def produce() -> list[dict[str, Any]]:
        info = _extract(f"ytsearch{limit}:{q}", _FLAT_OPTS)
        out: list[dict[str, Any]] = []
        for e in _entries(info):
            v = _map_video(e)
            out.append(
                {
                    "type": "video",
                    "videoId": v["videoId"],
                    "title": v["title"],
                    "author": v["author"],
                    "authorId": v["authorId"],
                    "videoThumbnails": v["videoThumbnails"],
                    "lengthSeconds": v["lengthSeconds"],
                    "viewCount": v["viewCount"],
                    "publishedText": v["publishedText"],
                }
            )
        return out

    return _cached(f"search:{type}:{limit}:{q}", produce)
