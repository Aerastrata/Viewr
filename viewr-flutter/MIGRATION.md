# Viewr — Kotlin → Flutter migration

One Flutter codebase targeting **Android phone, Android TV, and desktop (Linux/Windows/macOS)**.
The old Kotlin/Compose Android app lives at `../Achive/viewr-android/` and is the reference
for the port. The backend is unchanged, so this is a UI-only migration against a fixed API.

## Stack

| Concern | Choice | Replaces (Kotlin) |
|---|---|---|
| Playback | **media_kit** (libmpv) | Media3/ExoPlayer + MediaSessionService |
| State | **Riverpod 3** (Notifier / FutureProvider) | ViewModel + StateFlow |
| Networking | **dio** (hand-rolled `ViewrApi`) | Retrofit + OkHttp |
| Models | **json_serializable** | kotlinx.serialization |
| Nav | **go_router** (StatefulShellRoute) | navigation-compose |
| Images | **cached_network_image** | Coil |
| Prefs | **shared_preferences** | DataStore |

## Architecture (`lib/`)

```
core/        theme, providers (Riverpod)
data/        session, settings_store, repository, ui_video (+ Media helpers)
  api/       api_client (dio interceptors), viewr_api (all endpoints)
  models/    auth, video, library DTOs (+ .g.dart)
playback/    playback_controller (media_kit)
ui/
  components/ states, video_card, video_feed, viewr_header, mini_player
  nav/        routes, router, placeholder_screen
  screens/    login, home, watch  (+ per-screen notifier)
```

## Port status

**Done (foundation + first vertical slice):**
- [x] All DTOs, `Media`/`UiVideo` mappers, `SettingsStore`, `Session`, full `ViewrApi`, `Repository`
- [x] Cross-platform `PlaybackController` (media_kit) — state surface matches Kotlin
- [x] Login (screen + notifier)
- [x] Home feed (chips, infinite scroll, pull-to-refresh) — **shorts shelf interleave TODO**
- [x] Watch (loads detail, resolves DASH/HLS, resumes position, plays, "up next")
- [x] App shell: go_router + bottom nav + docked mini player
- [x] Verified: `flutter analyze` clean, unit tests pass, **debug APK builds**

**Not yet ported (Kotlin screens still to do):**
- [ ] Shorts / Clips (vertical player pool) — `shorts/`
- [ ] Explore, Subscriptions/Creators, Library, Search, Notifications
- [ ] Channel page
- [ ] Account / profile switch / profile edit / Settings
- [ ] Watch-page actions: like / save / subscribe / comments / playlists (Repository methods exist; UI not wired)
- [ ] `WatchedBar` batched progress loader on cards
- [ ] Fullscreen + orientation handling on watch

**Deferred platform work (see memory `viewr-playback-crux`):**
- [ ] Background audio + lock-screen/notification controls (`audio_service`, Android)
- [ ] Picture-in-Picture (Android phone, platform channel)
- [ ] TV: D-pad focus traversal pass; desktop: window sizing / keyboard shortcuts

## Running it

- **Android:** `flutter run` (SDK present). `flutter build apk` works today.
- **Linux desktop:** needs `clang cmake ninja-build gtk3-devel mpv-libs mpv-devel`
  (Fedora: `sudo dnf install clang cmake ninja-build gtk3-devel mpv-libs mpv-devel`), then `flutter run -d linux`.
- **Windows/macOS:** add the platform toolchain, then `flutter run -d windows|macos`.
