import 'dart:math' as math;

import '../playback/quality.dart';
import 'api/viewr_api.dart';
import 'models/auth.dart';
import 'models/library.dart';
import 'models/taste.dart';
import 'models/video.dart';
import 'settings_store.dart';
import 'ui_video.dart';

/// Thin wrapper over [ViewrApi] that maps wire DTOs to UI models and owns the
/// login → token persistence flow. All screens talk to the server through here.
/// Ported from the Kotlin `Repository`.
class Repository {
  Repository(this._settings, {ViewrApi? api}) : _api = api ?? ViewrApi();

  final SettingsStore _settings;
  final ViewrApi _api;

  /// videoId → last-seen card. Playback starts ~2s ahead of the watch detail
  /// fetch (deferred nav), so `open()` would otherwise seed the media
  /// notification + mini-player with empty title/author. Every feed that can be
  /// tapped remembers its cards here so [seen] can hand playback real metadata
  /// (title, author, thumbnail) at open time. Bounded — old entries evicted FIFO.
  final Map<String, UiVideo> _seen = {};
  static const _seenCap = 400;

  List<UiVideo> _remember(List<UiVideo> rows) {
    for (final r in rows) {
      if (r.title.isEmpty) continue;
      _seen.remove(r.videoId); // re-insert at end for FIFO recency
      _seen[r.videoId] = r;
    }
    while (_seen.length > _seenCap) {
      _seen.remove(_seen.keys.first);
    }
    return rows;
  }

  /// The last-seen card for [videoId], if any feed has surfaced it this session.
  UiVideo? seen(String videoId) => _seen[videoId];

  static const _shortsMaxHeight = 1080;
  static const _shortFilterPool = 60;

  // ── Auth ────────────────────────────────────────────────────────────────

  /// Set the server URL, authenticate, and persist the returned bearer token.
  Future<void> login(String baseUrl, String email, String password) async {
    await _settings.setBaseUrl(baseUrl);
    final res = await _api.login(LoginRequest(email: email.trim(), password: password));
    final token = res.token;
    if (!res.ok || token == null || token.isEmpty) {
      throw Exception(res.error ?? 'Invalid credentials');
    }
    await _settings.setSession(token, email.trim());
    try {
      await _cacheActiveProfile(await _api.session());
    } catch (_) {}
  }

  Future<void> logout() async {
    try {
      await _api.logout();
    } catch (_) {}
    await _settings.clearToken();
  }

  // ── Providers (source routing) ──────────────────────────────────────────────

  Future<Map<String, dynamic>> providersConfig() => _api.providersConfig();

  Future<bool> saveProvidersConfig(Map<String, dynamic> body) =>
      _api.saveProvidersConfig(body);

  Future<Map<String, dynamic>> testProvider(String kind, String url) =>
      _api.testProvider(kind, url);

  // ── Profiles ──────────────────────────────────────────────────────────────

  Future<Profile?> refreshActiveProfile() async {
    try {
      final p = await _api.session();
      await _cacheActiveProfile(p);
      return p;
    } catch (_) {
      return null;
    }
  }

  Future<List<Profile>> profiles() async {
    try {
      return await _api.profiles();
    } catch (_) {
      return const [];
    }
  }

  Future<Profile?> profile(String id) async {
    try {
      return await _api.profile(id);
    } catch (_) {
      return null;
    }
  }

  Future<Profile> switchProfile(String profileId, {String? password}) async {
    final profile =
        await _api.switchProfile(SwitchBody(profileId: profileId, password: password));
    await _cacheActiveProfile(profile);
    return profile;
  }

  Future<void> createProfile(String name, String email, String password,
      {String? color}) async {
    final ok = await _api.createProfile(CreateProfileBody(
        name: name.trim(), email: email.trim(), password: password, color: color));
    if (!ok) throw Exception('Something went wrong');
  }

  Future<void> updateProfile(String id, UpdateProfileBody body) async {
    final ok = await _api.updateProfile(id, body);
    if (!ok) throw Exception('Something went wrong');
    if (id == _settings.profileId) {
      try {
        await _cacheActiveProfile(await _api.session());
      } catch (_) {}
    }
  }

  Future<void> deleteProfile(String id) async {
    if (!await _api.deleteProfile(id)) throw Exception('Something went wrong');
  }

  Future<bool> verifyProfile(String id, String? password) async {
    try {
      return (await _api.verifyProfile(VerifyBody(id: id, password: password))).ok;
    } catch (_) {
      return false;
    }
  }

  Future<void> _cacheActiveProfile(Profile p) => _settings.setActiveProfile(
      p.id, p.name, p.avatar, p.accent.isNotEmpty ? p.accent : p.color);

  // ── Per-profile settings (synced JSON blob) ────────────────────────────────

  Future<Map<String, dynamic>> settings() async {
    try {
      return await _api.settings();
    } catch (_) {
      return const {};
    }
  }

  Future<void> saveSettings(Map<String, dynamic> blob) async {
    if (!await _api.saveSettings(blob)) throw Exception('Could not save settings');
  }

  Future<List<String>> chips() async {
    try {
      return (await _api.chips()).chips;
    } catch (_) {
      return const [];
    }
  }

  /// Personal feed: subscription uploads blended with the rec engine, mirroring
  /// the web home page (interleave subs + recs, dedupe by id, cap at [limit]).
  ///
  /// Deliberately does NOT fetch the Shorts-filter set — that call is ~1s slower
  /// than recs/subs and would gate first paint on a mere filter. The caller pairs
  /// this with [shortFilterIds] and drops leaked Shorts once they resolve, so the
  /// feed paints as soon as recs+subs are ready.
  Future<List<UiVideo>> homeCore(
      {int limit = 25, List<String> exclude = const [], String tag = ''}) async {
    final recsFuture = _api
        .recommendations(limit: limit, exclude: exclude.join(','), tag: tag)
        .then(_resolveRecs);

    if (tag.isNotEmpty) {
      return (await recsFuture).take(limit).toList();
    }

    final subsFuture = _api
        .subscriptionsFeed(page: 1)
        .then((w) => _enrich(w.videos.map((v) => v.toUi()).toList()))
        .catchError((_) => <UiVideo>[]);

    final results = await Future.wait([subsFuture, recsFuture]);
    return _interleave(results[0], results[1]).take(limit).toList();
  }

  /// Authoritative Shorts ids used to drop feed rows that are really Shorts
  /// (channel-upload cards don't carry Piped's isShort flag). Best-effort:
  /// returns an empty set on failure so filtering simply doesn't run that round.
  Future<Set<String>> shortFilterIds() async {
    try {
      final r = await _api.shorts(limit: _shortFilterPool);
      return r.shorts.map((s) => s.videoId).toSet();
    } catch (_) {
      return const <String>{};
    }
  }

  /// Alternate subs and recs near the top; drop duplicates by video id.
  List<UiVideo> _interleave(List<UiVideo> a, List<UiVideo> b) {
    final out = <UiVideo>[];
    final seen = <String>{};
    final max = math.max(a.length, b.length);
    for (var i = 0; i < max; i++) {
      for (final v in [i < a.length ? a[i] : null, i < b.length ? b[i] : null]) {
        if (v != null && seen.add(v.videoId)) out.add(v);
      }
    }
    return out;
  }

  /// Shorts shelf for the home page. Empty list if the source has none.
  Future<List<UiVideo>> shorts({int limit = 24, bool refresh = false}) async {
    try {
      final r = await _api.shorts(limit: limit, refresh: refresh);
      return r.shorts.map((s) {
        final proxied = Media.imageProxy(s.thumbnail);
        return UiVideo(
          videoId: s.videoId,
          title: s.title,
          author: s.author,
          authorId: s.authorId,
          thumbnailUrl: proxied.isNotEmpty ? proxied : Media.thumbFromId(s.videoId),
          avatarUrl: Media.imageProxy(s.avatar),
          meta: Media.viewsLabel(s.views),
        );
      }).toList();
    } catch (_) {
      return const [];
    }
  }

  List<String> recentFeedIds() => _settings.recentFeedIds;
  Future<void> rememberFeedIds(List<String> ids) =>
      _settings.pushRecentFeedIds(ids);

  final _warmed = <String>{};

  /// Pre-warm the stream extraction for videos the user is likely to open next
  /// (top of the feed, "up next"), so tapping plays warm (~2.6s) instead of
  /// paying the ~2-3s cold Piped extraction. De-duped; capped so we don't hammer
  /// the extractor. Fire-and-forget.
  void prewarm(Iterable<String> videoIds, {int max = 4}) {
    var n = 0;
    for (final id in videoIds) {
      if (n >= max) break;
      if (id.isEmpty || !_warmed.add(id)) continue;
      n++;
      _api.warm(id);
    }
  }

  Future<VideoDetail> video(String id) => _api.video(id);

  Future<int> dislikes(String id) async {
    try {
      return (await _api.dislikes(id)).dislikes;
    } catch (_) {
      return 0;
    }
  }

  List<UiVideo> related(VideoDetail detail) => _remember(detail.relatedUi());

  Future<List<UiVideo>> search(String query) async {
    final results = await _api.search(query, type: 'video');
    return _remember(
        results.map((r) => r.toUiOrNull()).whereType<UiVideo>().toList());
  }

  Future<List<String>> suggestions(String query) async {
    try {
      return (await _api.suggestions(query)).suggestions;
    } catch (_) {
      return const [];
    }
  }

  Future<double> progress(String videoId) async {
    try {
      return (await _api.progress(videoId)).position;
    } catch (_) {
      return 0.0;
    }
  }

  Future<void> saveProgress(
      String videoId, double position, double? duration) async {
    try {
      await _api.saveProgress(
          ProgressPost(videoId: videoId, position: position, duration: duration));
    } catch (_) {}
  }

  Future<void> recordWatch(String videoId, String title, String channel,
      {bool isShort = false}) async {
    try {
      await _api.recordWatch(WatchEvent(
          videoId: videoId, title: title, channel: channel, isShort: isShort));
    } catch (_) {}
  }

  /// Dedup signal for the Shorts shelf — mark a clip seen as soon as it's shown
  /// (a scroll-past counts). Separate from [recordWatch], which is the >=70%
  /// "watched" signal that feeds taste. Best-effort.
  Future<void> markShortSeen(String videoId) async {
    try {
      await _api.markShortSeen(videoId);
    } catch (_) {}
  }

  /// Fill in missing avatar/duration/authorId/meta via the batched /api/cards
  /// endpoint. Only looks up ids actually missing data; degrades to the input.
  Future<List<UiVideo>> _enrich(List<UiVideo> rows) async {
    if (rows.isEmpty) return rows;
    final needing = <String>{};
    for (final r in rows) {
      if (r.avatarUrl.isEmpty || r.lengthSeconds <= 0 || r.authorId.isEmpty) {
        needing.add(r.videoId);
      }
    }
    if (needing.isEmpty) return _remember(rows);
    Map<String, RecCard?> cards;
    try {
      cards = (await _api.cards(CardsRequest(videoIds: needing.toList()))).cards;
    } catch (_) {
      return _remember(rows);
    }
    if (cards.isEmpty) return _remember(rows);
    return _remember(rows.map((r) => r.mergeCard(cards[r.videoId])).toList());
  }

  Future<List<UiVideo>> recommendations(int limit,
      {List<String> exclude = const [], String tag = ''}) async {
    return _resolveRecs(await _api.recommendations(
        limit: limit, exclude: exclude.join(','), tag: tag));
  }

  /// Next page of "up next" suggestions, anchored to [seedId] so they stay about
  /// the current video rather than drifting into the generic home feed. Mirrors
  /// the React `RelatedFeed`.
  Future<List<UiVideo>> relatedMore(String seedId,
      {List<String> exclude = const [], int limit = 40}) async {
    return _resolveRecs(await _api.recommendations(
        limit: limit, exclude: exclude.join(','), seed: seedId));
  }

  /// Turn a recommendations response into render-ready rows: paint straight from
  /// the rec engine's backfilled cards, pay a per-video fetch only for the
  /// minority without one, and drop any id that still can't be resolved.
  Future<List<UiVideo>> _resolveRecs(RecommendationsResponse res) async {
    final ready = <String, UiVideo>{};
    final missing = <String>[];
    for (var i = 0; i < res.videoIds.length; i++) {
      final id = res.videoIds[i];
      final card = i < res.cards.length ? res.cards[i] : null;
      if (card != null && card.title.isNotEmpty) {
        ready[id] = card.toUi();
      } else {
        missing.add(id);
      }
    }
    final fetched = await Future.wait(missing.map((id) async {
      try {
        return MapEntry(id, (await _api.video(id)).toUi());
      } catch (_) {
        return MapEntry(id, null);
      }
    }));
    for (final e in fetched) {
      final v = e.value;
      if (v != null && v.title.isNotEmpty) ready[e.key] = v;
    }
    // Preserve the rec engine's ordering; unresolved ids are dropped.
    return _remember(
        res.videoIds.map((id) => ready[id]).whereType<UiVideo>().toList());
  }

  Future<List<UiVideo>> subscriptionsFeed({int page = 1}) async =>
      _enrich((await _api.subscriptionsFeed(page: page))
          .videos
          .map((v) => v.toUi())
          .toList());

  /// One page of an explore category — enriched cards + the server's hasMore.
  Future<(List<UiVideo>, bool)> exploreFeed(String category,
      {int page = 1}) async {
    final wrapper = await _api.exploreFeed(category, page: page);
    final cards = await _enrich(wrapper.videos.map((v) => v.toUi()).toList());
    return (cards, wrapper.hasMore);
  }

  Future<List<Subscription>> subscriptions() => _api.subscriptions();

  Future<ChannelInfo?> channelInfo(String channelId) async {
    try {
      return await _api.channel(channelId);
    } catch (_) {
      return null;
    }
  }

  Future<List<UiVideo>> channelVideos(String channelId,
      {String sort = 'latest', int page = 1}) async {
    try {
      final videos =
          (await _api.channelVideos(channelId, sort: sort, page: page)).videos;
      // Piped's channel API only returns newest-first, so sort client-side for
      // popular/oldest (over the fetched page).
      final sorted = [...videos];
      if (sort == 'popular') {
        sorted.sort((a, b) => b.viewCount.compareTo(a.viewCount));
      } else if (sort == 'oldest') {
        sorted.sort((a, b) => a.published.compareTo(b.published));
      }
      return sorted.map((v) => v.toUi()).toList();
    } catch (_) {
      return const [];
    }
  }

  Future<List<ChannelPlaylist>> channelPlaylists(String channelId) async {
    try {
      return await _api.channelPlaylists(channelId);
    } catch (_) {
      return const [];
    }
  }

  Future<List<UiVideo>> ytPlaylistVideos(String playlistId) async {
    try {
      return _enrich(
          (await _api.ytPlaylistVideos(playlistId)).map((v) => v.toUi()).toList());
    } catch (_) {
      return const [];
    }
  }

  Future<List<UiVideo>> channelLive(String channelId, {int page = 1}) async {
    try {
      return (await _api.channelLive(channelId, page: page))
          .videos
          .map((v) => v.toUi())
          .toList();
    } catch (_) {
      return const [];
    }
  }

  Future<void> setSubscribedById(
      String channelId, String author, String? avatar, bool subscribe) async {
    if (subscribe) {
      await _api.subscribe(
          SubscribeBody(channelId: channelId, author: author, avatar: avatar));
    } else {
      await _api.unsubscribe(channelId);
    }
  }

  Future<List<UiVideo>> history() async =>
      _enrich((await _api.history()).map((h) => h.toUi()).toList());

  Future<List<UiVideo>> watchLater() async =>
      _enrich((await _api.watchLater()).map((s) => s.toUi()).toList());

  Future<List<UiVideo>> liked() async =>
      _enrich((await _api.liked()).map((s) => s.toUi()).toList());

  Future<List<Playlist>> playlists() => _api.playlists();

  /// The videos in a playlist, enriched with thumbnails/duration for display.
  Future<List<UiVideo>> playlistVideos(int id) async =>
      _enrich((await _api.playlistItems(id)).map((s) => s.toUi()).toList());

  Future<TasteData> taste() => _api.taste();

  // ── Watch-page actions ──────────────────────────────────────────────────

  Future<CommentsResponse> comments(String videoId, {int limit = 20}) async {
    try {
      return await _api.comments(videoId, limit: limit);
    } catch (_) {
      return const CommentsResponse();
    }
  }

  Future<int?> commentCount(String videoId) async {
    try {
      return (await _api.comments(videoId, limit: 1)).commentCount;
    } catch (_) {
      return null;
    }
  }

  /// Whether the active profile likes / has saved this video, for toggle state.
  Future<(bool, bool)> likedAndSaved(String videoId) async {
    final results = await Future.wait([
      _api.liked().then((l) => l.any((r) => r.videoId == videoId)).catchError((_) => false),
      _api.watchLater().then((l) => l.any((r) => r.videoId == videoId)).catchError((_) => false),
    ]);
    return (results[0], results[1]);
  }

  Future<bool> isSubscribed(String channelId) async {
    try {
      return (await _api.subscriptionStatus(channelId)).subscribed;
    } catch (_) {
      return false;
    }
  }

  Future<String> notifyLevel(String channelId) async {
    try {
      return (await _api.subscriptionStatus(channelId)).notifyLevel;
    } catch (_) {
      return 'all';
    }
  }

  Future<void> setNotifyLevel(String channelId, String level) =>
      _api.setNotifyLevel(channelId, NotifyLevelBody(notifyLevel: level));

  Future<(List<UiVideo>, int)> notifications() async {
    final res = await _api.notifications();
    final cards = await _enrich(res.videos.map((v) => v.toUi()).toList());
    return (cards, res.unseenCount);
  }

  Future<void> markNotificationsSeen() async {
    try {
      await _api.markNotificationsSeen();
    } catch (_) {}
  }

  Future<void> setSubscribed(VideoDetail detail, bool subscribe) async {
    if (subscribe) {
      final avatar = detail.authorThumbnails.isNotEmpty
          ? detail.authorThumbnails.first.url
          : null;
      await _api.subscribe(SubscribeBody(
          channelId: detail.authorId, author: detail.author, avatar: avatar));
    } else {
      await _api.unsubscribe(detail.authorId);
    }
  }

  Future<void> setLiked(VideoDetail detail, bool liked) async {
    if (liked) {
      await _api.like(_saveBody(detail));
    } else {
      await _api.unlike(detail.videoId);
    }
  }

  Future<void> setSaved(VideoDetail detail, bool saved) async {
    if (saved) {
      await _api.saveLater(_saveBody(detail));
    } else {
      await _api.removeLater(detail.videoId);
    }
  }

  /// Add a feed card straight to Watch Later (from the card "..." menu, where we
  /// only have the lightweight [UiVideo], not a full [VideoDetail]).
  Future<void> saveLaterCard(UiVideo v) => _api.saveLater(SaveBody(
      videoId: v.videoId,
      title: v.title,
      author: v.author,
      lengthSeconds: v.lengthSeconds));

  /// Negative feedback from the card menu. `not_interested` hides this video;
  /// `block_channel` hides the whole channel. Channel is matched by name to
  /// mirror the web client.
  Future<void> notInterested(UiVideo v) =>
      _api.feedback(videoId: v.videoId, channel: v.author, kind: 'not_interested');
  Future<void> blockChannel(UiVideo v) =>
      _api.feedback(channel: v.author, kind: 'block_channel');

  /// Fraction watched (0–1) for each feed video that has meaningful progress,
  /// so home cards can show a resume bar. Best-effort — never throws.
  Future<Map<String, double>> progressFractions(List<UiVideo> videos) async {
    final ids =
        videos.where((v) => v.lengthSeconds > 0).map((v) => v.videoId).toList();
    if (ids.isEmpty) return const {};
    try {
      final map = await _api.progressBatch(BatchProgressRequest(ids: ids));
      final lengthOf = {for (final v in videos) v.videoId: v.lengthSeconds};
      final out = <String, double>{};
      map.forEach((id, p) {
        final len = lengthOf[id] ?? 0;
        if (len <= 0 || p.position <= 0) return;
        final f = (p.position / len).clamp(0.0, 1.0);
        if (f > 0.02) out[id] = f; // ignore trivially-small progress
      });
      return out;
    } catch (_) {
      return const {};
    }
  }

  Future<List<PlaylistOption>> playlistsFor(String videoId) async {
    try {
      return await _api.playlistsFor(videoId);
    } catch (_) {
      return const [];
    }
  }

  Future<void> togglePlaylist(int playlistId, VideoDetail detail, bool add) async {
    if (add) {
      await _api.addToPlaylist(playlistId, _saveBody(detail));
    } else {
      await _api.removeFromPlaylist(playlistId, detail.videoId);
    }
  }

  Future<void> createPlaylist(String title) =>
      _api.createPlaylist(CreatePlaylistBody(title: title.trim()));

  SaveBody _saveBody(VideoDetail d) => SaveBody(
      videoId: d.videoId,
      title: d.title,
      author: d.author,
      lengthSeconds: d.lengthSeconds);

  /// DASH/HLS source for a video, as an absolute URL the player can stream.
  String? playbackUrl(VideoDetail detail) {
    final hls = detail.hlsUrl;
    if (detail.liveNow && hls != null && hls.isNotEmpty) {
      return Media.absolute('/api/hls?url=${Uri.encodeQueryComponent(hls)}');
    }
    if (detail.adaptiveFormats.isNotEmpty) {
      return Media.absolute('/api/dash/${detail.videoId}');
    }
    if (hls != null && hls.isNotEmpty) {
      return Media.absolute('/api/hls?url=${Uri.encodeQueryComponent(hls)}');
    }
    if (detail.formatStreams.isNotEmpty) {
      return Media.absolute(detail.formatStreams.first.url);
    }
    return null;
  }

  /// The user-selectable qualities for a video, highest first. Each is a
  /// single-rep DASH manifest (`/api/dash/{id}?height=N`) that media_kit starts
  /// fast (~2.6s at 1080p) AND seeks natively — YouTube-grade. Limited to H.264
  /// (AVC1) tiers up to 1080p for hardware decode + reliability. The first entry
  /// (highest) is the default playback source. Falls back to the fast progressive
  /// stream for the rare video without adaptive AVC1 (e.g. some live edges).
  List<PlaybackOption> qualityOptions(VideoDetail detail) {
    final out = <PlaybackOption>[];
    if (!detail.liveNow) {
      final heights = <int>{};
      for (final f in detail.adaptiveFormats) {
        if (!f.type.startsWith('video/') || !f.type.contains('avc1')) continue;
        final h = _streamHeight(f);
        if (h > 0 && h <= 1080) heights.add(h);
      }
      final sorted = heights.toList()..sort((a, b) => b.compareTo(a));
      for (final h in sorted) {
        out.add(PlaybackOption(label: '${h}p', height: h));
      }
    }
    if (out.isEmpty) {
      final fast = fastStartUrl(detail);
      if (fast != null) {
        out.add(PlaybackOption(label: 'Auto', height: 0, progressiveUrl: fast));
      }
    }
    return out;
  }

  /// Resolve a chosen [option] to concrete stream URLs. HD tiers fetch the raw
  /// (seekable) video + audio mp4 pair by height; the progressive tier plays its
  /// muxed URL directly. Returns null if the pair can't be fetched.
  Future<StreamSources?> resolveSource(
      String videoId, PlaybackOption option) async {
    if (option.isProgressive) {
      return StreamSources(video: option.progressiveUrl!);
    }
    try {
      final r = await _api.streamPair(videoId, option.height);
      if (r.video.isEmpty) return null;
      return StreamSources(
        video: Media.absolute(r.video),
        audio: r.audio.isEmpty ? null : Media.absolute(r.audio),
      );
    } catch (_) {
      return null;
    }
  }

  /// The stream to open a video with on first play: the seekable direct 1080p
  /// pair, falling back to the (non-seekable) DASH manifest if the pair can't be
  /// resolved. Used by the fast launcher, which only has a videoId.
  Future<StreamSources> startSource(String videoId) async {
    try {
      final r = await _api.streamPair(videoId, 1080);
      if (r.video.isNotEmpty) {
        return StreamSources(
          video: Media.absolute(r.video),
          audio: r.audio.isEmpty ? null : Media.absolute(r.audio),
        );
      }
    } catch (_) {
      // fall through to the manifest
    }
    return StreamSources(
        video: Media.absolute('/api/dash/$videoId?height=1080'));
  }

  /// Playback URL optimized for fast start on the watch screen. Prefers a
  /// progressive (single-file, usually direct-CDN) stream so libmpv paints a
  /// frame in ~1s, falling back to the DASH manifest. libmpv buffers a full
  /// 1080p DASH segment before its first frame (~9-13s on-device), whereas a
  /// progressive MP4 byte-ranges and starts almost immediately — the same
  /// trade the Kotlin app makes for Shorts. Live stays on HLS/DASH.
  ///
  /// Trade-off: progressive tops out at 720p (YouTube itag 22), so this is
  /// faster-but-lower-max-quality than [playbackUrl]. Revisit if we later add
  /// adaptive quality control.
  String? fastStartUrl(VideoDetail detail) {
    if (detail.liveNow) return playbackUrl(detail);
    final progressive =
        detail.formatStreams.where((s) => s.url.isNotEmpty).toList();
    if (progressive.isEmpty) return playbackUrl(detail);
    progressive.sort((a, b) => math
        .min(_streamHeight(a), _shortsMaxHeight)
        .compareTo(math.min(_streamHeight(b), _shortsMaxHeight)));
    return Media.absolute(progressive.last.url);
  }

  /// Playback url tuned for Shorts: prefer a progressive (single-file) stream,
  /// locking onto the highest resolution not exceeding 1080p. Falls back to
  /// [playbackUrl].
  String? shortPlaybackUrl(VideoDetail detail) {
    final progressive = detail.formatStreams.where((s) => s.url.isNotEmpty).toList();
    if (progressive.isEmpty) return playbackUrl(detail);
    progressive.sort((a, b) => math.min(_streamHeight(a), _shortsMaxHeight)
        .compareTo(math.min(_streamHeight(b), _shortsMaxHeight)));
    return Media.absolute(progressive.last.url);
  }

  int _streamHeight(VideoStream s) {
    final label = s.qualityLabel.isNotEmpty ? s.qualityLabel : s.quality;
    final m = RegExp(r'(\d+)').firstMatch(label);
    return m != null ? int.parse(m.group(1)!) : 0;
  }
}
