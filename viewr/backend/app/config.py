"""Central runtime configuration for the recommendation engine.

Every behavioural addition beyond plain nearest-neighbour retrieval is gated by
a feature flag here, so any phase can be switched off instantly via an
environment variable without shipping new logic. Tunable weights live here too
so the feed can be calibrated without code changes.
"""
import os


def _flag(name: str, default: bool = False) -> bool:
    raw = os.environ.get(name)
    if raw is None:
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


def _num(name: str, default: float) -> float:
    try:
        return float(os.environ[name])
    except (KeyError, ValueError):
        return default


def _int(name: str, default: int) -> int:
    try:
        return int(os.environ[name])
    except (KeyError, ValueError):
        return default


# --- Phase 1: post-retrieval re-ranking ----------------------------------
# Master switch. When off, retrieval falls back to the original interleave and
# none of the scoring below runs.
RANKING_ENABLED = _flag("RANKING_ENABLED", False)
# Multiplier on `limit` for how many candidates to pull per interest before the
# re-ranker trims back down. More headroom = better diversity/freshness picks.
RANKING_OVERFETCH = _num("RANKING_OVERFETCH", 3.0)
# Blend weights for the final score: similarity vs freshness. Freshness is
# weighted heavily enough to keep the feed *mainly* recent — a slightly
# less-similar recent video should beat a very-similar years-old one — without a
# hard recency cutoff, so the occasional older gem still surfaces.
RANK_W_SIM = _num("RANK_W_SIM", 1.0)
RANK_W_FRESH = _num("RANK_W_FRESH", 0.45)
# A candidate this many days old scores ~0.5 on the freshness axis. Tighter than
# before so "fresh" means weeks, not months — pulls the feed toward recent uploads.
FRESH_HALFLIFE_DAYS = _num("FRESH_HALFLIFE_DAYS", 18.0)
# Per-response diversity caps applied greedily over the ranked list.
MAX_PER_CHANNEL = _int("MAX_PER_CHANNEL", 2)
# Favourite channels get a higher cap (so binges pull more in) but are no longer
# fully exempt — this prevents a single favourite from flooding a whole page.
FAV_MAX_PER_CHANNEL = _int("FAV_MAX_PER_CHANNEL", 3)
MAX_PER_CLUSTER = _int("MAX_PER_CLUSTER", 6)

# Home composition quota (§6): rather than one ranked list, the Home feed is
# bucketed into lanes and interleaved, so subscribed creators are guaranteed a
# slice (not left to compete in the ranked pool) and discovery is guaranteed.
# Subscribed + adjacent take these shares; the established-interest lane gets the
# remainder. Disable to fall back to the single-list retrieval.
HOME_QUOTA_ENABLED = _flag("HOME_QUOTA_ENABLED", True)
HOME_SUB_QUOTA = _num("HOME_SUB_QUOTA", 0.30)
HOME_ADJ_QUOTA = _num("HOME_ADJ_QUOTA", 0.30)


# --- Phase 2: time-of-day context ----------------------------------------
# When on, the taste seed is biased toward watches from the current part of the
# day/week before clustering, so evening recs differ from morning ones.
TIME_CONTEXT_ENABLED = _flag("TIME_CONTEXT_ENABLED", False)
# Optional IANA timezone (e.g. "Europe/London") for bucketing. When unset, the
# server's local timezone is used — fine for a single-household self-host.
TIME_CONTEXT_TZ = os.environ.get("TIME_CONTEXT_TZ") or None


# --- Phase 3: cross-session impression dedup -----------------------------
# Demote videos already shown to this profile in previous pages/sessions.
# Takes effect on the re-rank path, so it needs RANKING_ENABLED too.
IMPRESSION_DEDUP_ENABLED = _flag("IMPRESSION_DEDUP_ENABLED", False)
# How fast a past impression fades (per hour). ~0.05 ≈ 14h half-life.
IMPRESSION_DECAY_PER_HOUR = _num("IMPRESSION_DECAY_PER_HOUR", 0.05)
# Strength of the demotion. Higher = harder push-down for repeat shows.
IMPRESSION_PENALTY_STRENGTH = _num("IMPRESSION_PENALTY_STRENGTH", 3.0)
# Impressions older than this are pruned (they already score ~no penalty).
IMPRESSION_TTL_DAYS = _int("IMPRESSION_TTL_DAYS", 30)


# --- Phase 4: explicit negative feedback ---------------------------------
# Apply "not interested" / "don't recommend channel" signals to the feed. The
# UI records signals regardless; this only gates whether they shape retrieval.
FEEDBACK_ENABLED = _flag("FEEDBACK_ENABLED", False)
# This many "not interested" hits on one channel within the window auto-mutes it.
FEEDBACK_CHANNEL_MUTE_THRESHOLD = _int("FEEDBACK_CHANNEL_MUTE_THRESHOLD", 2)
# Rolling window (days) for the auto-mute count — older hits age out, so a
# channel un-mutes itself if the user stops rejecting it.
FEEDBACK_CHANNEL_MUTE_DAYS = _int("FEEDBACK_CHANNEL_MUTE_DAYS", 30)


# --- Channel affinity (more of the creators you watch) -------------------
# When on, channels you watch a lot are treated as favourites: they're exempt
# from loop-suppression, get a reserved slice of every feed, and (on the rerank
# path) a scoring boost. Without this the engine only ever *suppresses* repeat
# channels, so bingeing one creator pushes them out instead of pulling more in.
CHANNEL_AFFINITY_ENABLED = _flag("CHANNEL_AFFINITY_ENABLED", True)
# A channel watched at least this many times (within the history window) counts
# as a favourite. Set high enough that a handful of incidental watches (e.g. a
# stray short) doesn't promote a channel to favourite status and let it flood.
CHANNEL_AFFINITY_MIN_WATCHES = _int("CHANNEL_AFFINITY_MIN_WATCHES", 6)
# Share of each page reserved for videos from favourite channels, woven through
# the feed rather than tacked on the end.
CHANNEL_AFFINITY_RATIO = _num("CHANNEL_AFFINITY_RATIO", 0.3)
# How many top favourite channels to draw the reserved slice from / keep stocked
# with fresh uploads per request.
CHANNEL_AFFINITY_TOP_N = _int("CHANNEL_AFFINITY_TOP_N", 4)
# One favourite pick woven in for every N general picks.
CHANNEL_AFFINITY_WEAVE_EVERY = _int("CHANNEL_AFFINITY_WEAVE_EVERY", 3)
# Rerank-path boost weight for candidates from favourite channels (scaled by how
# heavily the channel is watched). Inert unless RANKING_ENABLED.
RANK_W_CHANNEL = _num("RANK_W_CHANNEL", 0.3)


# --- Interest clustering -------------------------------------------------
# Cosine distance at which the watch-history dendrogram is cut into interests.
# Lower = tighter, niche-aware clusters (self-hosting splits off from general
# tech); higher = broader groupings. Was a hard-coded 0.88; tightened so niches
# get their own centroid and retrieval stays on-topic instead of averaging out.
CLUSTER_DISTANCE = _num("CLUSTER_DISTANCE", 0.82)
# Drop interest clusters lighter than this fraction of the seed window, so a
# single stray watch (e.g. one viral clip among ten tech videos) doesn't earn
# its own centroid and pull a whole cluster of off-topic recs. The largest
# cluster is always kept, so a profile with all-distinct watches still retrieves.
CLUSTER_MIN_WEIGHT = _num("CLUSTER_MIN_WEIGHT", 0.15)


# --- Ingestion relevance gate --------------------------------------------
# A watched video's "related videos" (YouTube's rail) are the corpus's main
# growth source, but for tech/gaming watches that rail is padded with viral
# trending clips (Spider-Man trailers, talent-show compilations). Gate each
# related candidate by cosine similarity to its parent video so only on-topic
# neighbours enter the shared corpus. Off-topic junk scores ~0.0–0.15 against a
# tech parent; genuine neighbours score 0.25+. Inert if the parent has no vector.
INGEST_RELEVANCE_GATE = _flag("INGEST_RELEVANCE_GATE", True)
INGEST_RELEVANCE_MIN = _num("INGEST_RELEVANCE_MIN", 0.2)


# --- Watched-completion exclusion ----------------------------------------
# A profile's videos watched past this fraction of their duration are treated as
# finished and kept out of recommendations — permanently, not just within the
# recent-watch window. The resume bar / "continue watching" reads the same
# playback_progress table and is unaffected.
COMPLETION_THRESHOLD = _num("COMPLETION_THRESHOLD", 0.75)


# --- Shorts seen-exclusion ----------------------------------------------
# A short the profile has already seen (scrolling onto one logs it to
# watch_history) is kept out of the Shorts shelf for this many days, so seen
# clips don't cycle back until they age past the window. DB-backed, so it
# survives backend restarts — unlike the in-memory recent-served deque.
SHORTS_SEEN_DAYS = _int("SHORTS_SEEN_DAYS", 30)


# --- Phase 5: tag system -------------------------------------------------
# Master switch for the chip bar + tag-aware retrieval. When off, no enrichment
# runs, the `tag` query param is ignored, and rerank applies no tag boost.
TAGS_ENABLED = _flag("TAGS_ENABLED", False)
# Soft-boost weight: how strongly a candidate's overlap with the profile's
# top history tags lifts it in the re-ranker. A tapped chip is a *hard* filter
# applied at retrieval and is unaffected by this.
TAG_BOOST = _num("TAG_BOOST", 0.25)
# Background enrichment: how many untagged candidates to resolve per pass and
# how long to wait between passes. Enrichment hits the Piped /streams endpoint
# once per video, so keep the batch modest to stay polite.
TAG_ENRICH_BATCH = _int("TAG_ENRICH_BATCH", 20)
TAG_ENRICH_INTERVAL = _num("TAG_ENRICH_INTERVAL", 300.0)
# Hard cap on canonical tags stored per video / shown in the chip bar.
MAX_TAGS_PER_VIDEO = _int("MAX_TAGS_PER_VIDEO", 5)
# How many history-derived chips the profile sees (personalised, shown first)
# before the global baseline pads the bar out.
CHIP_PERSONAL_COUNT = _int("CHIP_PERSONAL_COUNT", 8)

