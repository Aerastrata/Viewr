"""Creator-keyword → canonical-tag normalisation.

Piped exposes a video's creator-supplied `tags` (free text, unbounded) and a
single `category`. Those are too noisy to drive a chip bar directly, so this
module collapses them onto a small, fixed vocabulary defined in
`tag_keywords.json`. Keywords that don't resolve to a known tag are dropped —
keeping the chip set consistent and predictable rather than reflecting every
idiosyncratic tag a creator typed.

Pure, dependency-free, and deterministic so it's trivial to test.
"""
import json
import re
from pathlib import Path

from . import config

_TAXONOMY_PATH = Path(__file__).with_name("tag_keywords.json")


def _load() -> tuple[dict[str, re.Pattern], dict[str, str], list[str]]:
    """Compile the taxonomy into:
      * canonical tag -> whole-word regex over its synonyms
      * Piped category -> canonical tag
      * ordered list of canonical tags (drives chip ordering / global baseline)
    """
    data = json.loads(_TAXONOMY_PATH.read_text())
    patterns: dict[str, re.Pattern] = {}
    order: list[str] = []
    for tag, synonyms in data["tags"].items():
        # Longest-first so multi-word phrases ("video game") win over their
        # single-word substrings, and escape each synonym for safe regex use.
        alts = sorted((re.escape(s) for s in synonyms), key=len, reverse=True)
        patterns[tag] = re.compile(r"\b(?:" + "|".join(alts) + r")\b")
        order.append(tag)
    genres = {k.lower(): v for k, v in data.get("genres", {}).items()}
    return patterns, genres, order


_PATTERNS, _GENRES, _ORDER = _load()


def normalize_keywords(keywords, genre: str | None = None) -> list[str]:
    """Resolve raw creator keywords + genre to canonical tags.

    Matching is whole-word and case-insensitive over the joined keyword text, so
    "minecraft survival" and "epic gameplay moments" both resolve to `gaming`.

    Creator keywords are noisy: channels stuff the same tags onto every upload
    (a product review tagged "gaming"), and incidental phrases trip single words
    ("c & c music factory" -> music, "temu haul" -> fashion). So a tag is only
    assigned with corroboration — either two independent keyword hits, or the
    YouTube category backs it up *and* at least one keyword agrees. That drops
    stray single-word matches and bare channel-default categories (a comedy
    channel filed under "Gaming") while keeping genuinely on-topic tags.

    Result is de-duplicated, ordered by the taxonomy (genre tag floated to the
    front), and capped at MAX_TAGS_PER_VIDEO.
    """
    blob = " ".join(k for k in (keywords or []) if isinstance(k, str)).lower()
    genre_tag = _GENRES.get((genre or "").strip().lower())

    found: set[str] = set()
    if blob:
        for tag, pattern in _PATTERNS.items():
            # Count occurrences, not mere presence: repetition is the signal that
            # separates a video genuinely about a topic from one that mentions it
            # in passing.
            hits = len(pattern.findall(blob))
            if hits >= 2 or (tag == genre_tag and hits >= 1):
                found.add(tag)

    # Keep taxonomy order for stable output, genre tag floated to the front so a
    # video's primary category leads — but only when it earned its place above.
    ordered = ([genre_tag] if genre_tag in found else []) + [
        t for t in _ORDER if t in found and t != genre_tag
    ]
    return ordered[: config.MAX_TAGS_PER_VIDEO]


def global_chips() -> list[str]:
    """The baseline chip set (every canonical tag, taxonomy order). Used to pad
    the chip bar when a profile has too few personalised tags."""
    return list(_ORDER)
