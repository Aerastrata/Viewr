<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/branding/viewr-wordmark-light.png">
    <img alt="Viewr" src="docs/branding/viewr-wordmark-dark.png" width="330">
  </picture>
</p>

<p align="center">
  A self-hosted video app with its own recommendation engine, built in Flutter and Next.js.
</p>

<p align="center">
  <a href="LICENSE"><img alt="License: GPL-3.0" src="https://img.shields.io/badge/license-GPL--3.0-blue"></a>
  <img alt="Platforms: Android, Web, Linux, Windows, macOS" src="https://img.shields.io/badge/platform-Android%20%7C%20Web%20%7C%20Desktop-black">
  <img alt="Flutter 3.44" src="https://img.shields.io/badge/Flutter-3.44-02569B">
  <img alt="Python 3.11" src="https://img.shields.io/badge/Python-3.11-3776AB">
  <img alt="Next.js 16" src="https://img.shields.io/badge/Next.js-16-000000">
</p>

<p align="center">
  <img src="docs/screenshots/01-channel.jpg" alt="Viewr channel page" width="100%">
</p>

> **Viewr is an independent, non-commercial hobby project.** It is not affiliated
> with, endorsed by, or sponsored by Google LLC or any video platform. All product
> names and trademarks belong to their owners and are used only to describe
> compatibility. See [Legal](#legal) before running it.

## Recommendations that are actually yours

Most feeds are one ranked list reused everywhere, tuned for someone else's goals.
Viewr runs its own recommendation engine on your server. It learns from what each
profile watches, finishes, likes and skips, and it never sends that history
anywhere else. Nothing about your viewing leaves the machine it runs on.

Viewr is the front end and the brain. It reads public video metadata and streams
through open-source extractors you run yourself: [yt-dlp](https://github.com/yt-dlp/yt-dlp)
and a [Piped](https://github.com/TeamPiped/Piped) API instance. A per-operation
router picks the best source for each request and falls back to the other.

## Screenshots

| | |
|---|---|
| ![Subscriptions](docs/screenshots/02-subscriptions.jpg) | ![Search](docs/screenshots/03-search.jpg) |
| **Subscriptions** — the latest from every creator you follow, in one feed | **Search** — fast results with durations, views and dates |
| ![Channel](docs/screenshots/01-channel.jpg) | ![SponsorBlock](docs/screenshots/04-sponsorblock.jpg) |
| **Channels** — banner, about, shelves and per-creator notifications | **SponsorBlock** — choose what to skip, per category |

<sub>Screenshots show Blender Studio open movies (CC BY) and NASA Goddard videos (public domain), captured from a throwaway demo profile.</sub>

## What it does

**A home feed built around your interests**<br>
Your watch history is embedded and clustered into separate interests, so a week
of cooking videos doesn't drown out the programming channels you also follow.
Each interest gets its own retrieval pass, and the results are interleaved.

**Fresh, varied, never repetitive**<br>
Candidates are re-ranked for freshness, then capped per channel and per interest
so no single source dominates a page. Videos you've already scrolled past are
remembered and rotated out.

**Profiles for everyone**<br>
Each person gets their own profile, optional password, history, likes, playlists,
subscriptions and taste. One person's binge never leaks into another's feed.

**Everything you'd expect from a video app**<br>
Subscriptions with per-creator notification levels, Watch later, liked videos,
playlists, history with resume, comments, channel pages, search with topic
chips, and a vertical clips player.

**Skip the filler**<br>
[SponsorBlock](https://sponsor.ajay.app/) support skips sponsor, self-promotion
and interaction-reminder segments, per category. It can be turned off.

**One app, every screen**<br>
The Flutter client runs on Android, Linux, Windows, macOS and the web, with a
touch layout for phones and a sidebar layout for wide screens. The web build is
served by the frontend at `/app`.

**Keeps itself working**<br>
The yt-dlp service updates yt-dlp on start and every 12 hours, and restarts
itself when there's something new. When an extractor changes upstream, a fix
usually arrives without a rebuild.

## How the recommendation engine works

| Stage | What happens | Code |
|---|---|---|
| Embedding | Video titles, tags and descriptions are embedded with `all-MiniLM-L6-v2` (sentence-transformers) | `viewr/backend/app/embedder.py` |
| Item store | One shared vector collection in Qdrant, enriched in the background with card metadata | `viewr/backend/app/vector_store.py` |
| Taste | A profile's recent watches are clustered (average-linkage, cosine) into interest centroids | `viewr/backend/app/clustering.py` |
| Retrieval | Approximate nearest-neighbour search per interest, interleaved, minus already-seen and hidden items | `viewr/backend/app/main.py` |
| Ranking | Freshness re-score, then per-channel and per-cluster diversity caps | `viewr/backend/app/ranking.py` |
| Feedback | Watches, completions, likes, "not interested" and impressions feed back in | `viewr/backend/app/feedback.py`, `impressions.py` |
| Context | Seed rows adapt to time of day | `viewr/backend/app/time_context.py` |

## Architecture

```
viewr-flutter/          Flutter client (Android, desktop, web)
viewr/frontend/         Next.js 16: web UI, API routes, auth/profiles, stream proxying
viewr/backend/          FastAPI recommendation engine (sentence-transformers, Qdrant)
viewr/ytdlp/            FastAPI wrapper around yt-dlp that returns Viewr's JSON;
                        self-updating (update.py, entrypoint.sh)
viewr/streams/          Compose file for the yt-dlp service, PO-token provider
                        and stream proxy
viewr/postgres/         Profiles, history, playlists, subscriptions, settings
viewr/qdrant/           Vector store for the item embeddings
viewr/redis/            Cache
app-assets/             Design tokens and icons shared across clients
```

| Concern | Source | Code |
|---|---|---|
| Video, playlist and channel metadata, streams | yt-dlp service | `viewr/ytdlp/main.py`, `viewr/frontend/lib/providers/ytdlp.ts` |
| Search, channels, fallback metadata | Piped API (run separately) | `viewr/frontend/lib/providers/piped.ts` |
| Which source handles what | Per-operation provider router | `viewr/frontend/lib/providers/router.ts` |
| Recommendations, chips, clips feed | Viewr backend | `viewr/backend/app/main.py` |
| Skip segments | SponsorBlock API | `viewr-flutter/lib/playback/sponsorblock.dart` |

## Getting started

### Requirements

- Docker with Compose, and an external Docker network named `homelab`
  (`docker network create homelab`)
- A Piped API instance you run yourself (see the Piped docs)
- A CPU is enough for the backend's embedding model
- Flutter **3.44** (Dart 3.12) to build the app or the web client

### Run the server

```bash
git clone https://github.com/Aerastrata/Viewr.git
cd Viewr/viewr
./start.sh
```

`start.sh` brings up Postgres, Redis and Qdrant, then the stream services in
`viewr/streams/`, then the backend and frontend. The web UI is on port `3001`.
On first visit the setup screen asks for the address of a Piped API instance you
run; video playback and playlists go through the yt-dlp service first.

To rebuild after pulling changes:

```bash
./build.sh            # frontend and backend
./build.sh frontend   # just one
```

### Build the web client

The Flutter web build is served by the frontend from `public/app` and isn't
committed:

```bash
cd viewr-flutter
flutter pub get
flutter build web --release --base-href /app/ --output ../viewr/frontend/public/app
cd ../viewr && ./build.sh frontend
```

### Build the Android app

```bash
cd viewr-flutter
flutter build apk --release
```

Sign in with the address of your frontend (for example `http://192.168.1.10:3001`).

### Keeping yt-dlp current

The yt-dlp service updates itself, so you rarely need to touch it. It's tuned
with environment variables in `viewr/streams/docker-compose.yml`:

| Variable | Default | Meaning |
|---|---|---|
| `YTDLP_CHANNEL` | `nightly` | `nightly` or `stable` |
| `YTDLP_UPDATE_HOURS` | `12` | How often to check for a new release |
| `YTDLP_AUTO_UPDATE` | `1` | Set `0` to pin the version baked into the image |
| `YTDLP_FALLBACK_CLIENTS` | `web_embedded` | yt-dlp player clients to retry with when extraction asks for sign-in |

The PO-token provider plugin is kept on the same version as the
`bgutil-pot` server automatically. See yt-dlp's
[PO Token Guide](https://github.com/yt-dlp/yt-dlp/wiki/PO-Token-Guide) for what
it does.

## Development

```bash
# Flutter client
cd viewr-flutter && flutter analyze && flutter run

# Frontend
cd viewr/frontend && npm install && npm run dev

# Backend
cd viewr/backend && pip install -r requirements.txt && uvicorn app.main:app --reload
```

## Legal

Viewr is a personal, non-commercial project shared for educational and
self-hosting purposes.

- **No affiliation.** Viewr is not affiliated with, endorsed by, or sponsored by
  Google LLC, YouTube, or any other video service. YouTube is a trademark of
  Google LLC. Other names belong to their respective owners and appear only to
  describe compatibility.
- **No downloading.** Viewr has no download or offline-save feature. It plays
  streams for viewing, the same as a browser would.
- **No content is hosted or distributed.** Viewr ships no videos, thumbnails or
  other third-party media. Anything you watch comes from the upstream service at
  the moment you request it.
- **Your responsibility.** You're responsible for how you run Viewr and for
  following the terms of any service you connect it to and the laws where you
  live. Don't use it to infringe copyright or to put load on services you don't
  have permission to use.
- **Third-party software.** Metadata and streams are resolved by
  [yt-dlp](https://github.com/yt-dlp/yt-dlp) (Unlicense) and, optionally,
  [Piped](https://github.com/TeamPiped/Piped) (AGPL-3.0), run as separate
  services. Skip segments come from [SponsorBlock](https://sponsor.ajay.app/)
  under its own terms.

If you are a rights holder and believe something in this repository is a
problem, please [open an issue](https://github.com/Aerastrata/Viewr/issues) and
it will be dealt with promptly.

## License

Viewr is free software: you can redistribute it and/or modify it under the terms
of the [GNU General Public License](LICENSE) as published by the Free Software
Foundation, either version 3 of the License, or (at your option) any later
version.
