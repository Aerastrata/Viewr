import 'package:dio/dio.dart';

import '../../playback/quality.dart';
import '../models/auth.dart';
import '../models/library.dart';
import '../models/taste.dart';
import '../models/video.dart';
import 'api_client.dart';

/// Typed wrapper over the Viewr backend. Hand-rolled over dio (rather than
/// retrofit codegen) — one method per endpoint, mirroring the Kotlin `ViewrApi`.
class ViewrApi {
  ViewrApi({Dio? dio}) : _dio = dio ?? ApiClient.instance.dio;
  final Dio _dio;

  // Helpers ────────────────────────────────────────────────────────────────

  Future<T> _get<T>(
    String path,
    T Function(Object? data) parse, {
    Map<String, dynamic>? query,
  }) async {
    final res = await _dio.get(path, queryParameters: query);
    return parse(res.data);
  }

  /// A fire-and-forget mutation; returns true on a 2xx.
  Future<bool> _ok(Future<Response> req) async {
    final res = await req;
    final code = res.statusCode ?? 0;
    return code >= 200 && code < 300;
  }

  static List<Map<String, dynamic>> _list(Object? data) =>
      (data as List).cast<Map<String, dynamic>>();

  // ── Auth ──────────────────────────────────────────────────────────────────

  Future<LoginResponse> login(LoginRequest body) async {
    final res = await _dio.post('api/auth/login', data: body.toJson());
    return LoginResponse.fromJson(res.data as Map<String, dynamic>);
  }

  Future<Profile> session() =>
      _get('api/auth/session', (d) => Profile.fromJson(d as Map<String, dynamic>));

  Future<bool> logout() => _ok(_dio.post('api/auth/logout'));

  Future<Profile> switchProfile(SwitchBody body) async {
    final res = await _dio.post('api/auth/switch', data: body.toJson());
    return Profile.fromJson(res.data as Map<String, dynamic>);
  }

  // ── Profiles ──────────────────────────────────────────────────────────────

  Future<List<Profile>> profiles() =>
      _get('api/profiles', (d) => _list(d).map(Profile.fromJson).toList());

  Future<bool> createProfile(CreateProfileBody body) =>
      _ok(_dio.post('api/profiles', data: body.toJson()));

  Future<Profile> profile(String id) => _get(
      'api/profiles/$id', (d) => Profile.fromJson(d as Map<String, dynamic>));

  Future<bool> updateProfile(String id, UpdateProfileBody body) =>
      _ok(_dio.patch('api/profiles/$id', data: body.toJson()));

  Future<bool> deleteProfile(String id) =>
      _ok(_dio.delete('api/profiles', queryParameters: {'id': id}));

  Future<OkResponse> verifyProfile(VerifyBody body) async {
    final res = await _dio.post('api/profiles/verify', data: body.toJson());
    return OkResponse.fromJson(res.data as Map<String, dynamic>);
  }

  // ── Settings (synced JSON blob) ───────────────────────────────────────────

  Future<Map<String, dynamic>> settings() => _get(
      'api/settings', (d) => (d as Map).cast<String, dynamic>());

  Future<bool> saveSettings(Map<String, dynamic> body) =>
      _ok(_dio.put('api/settings', data: body));

  // ── Providers (source routing / instances) ─────────────────────────────────

  /// `{ config: {routing, instances}, defaults: {routing}, providerKinds, operations }`.
  Future<Map<String, dynamic>> providersConfig() =>
      _get('api/providers', (d) => (d as Map).cast<String, dynamic>());

  /// Persist `{ routing, instances }`.
  Future<bool> saveProvidersConfig(Map<String, dynamic> body) =>
      _ok(_dio.put('api/providers', data: body));

  /// Live connection test → `{ ok, latencyMs, version?, error? }`.
  Future<Map<String, dynamic>> testProvider(String kind, String url) async {
    final res =
        await _dio.post('api/providers/test', data: {'kind': kind, 'url': url});
    return (res.data as Map).cast<String, dynamic>();
  }

  // ── Recommendations / feed ────────────────────────────────────────────────

  Future<RecommendationsResponse> recommendations({
    int limit = 24,
    String exclude = '',
    String tag = '',
    String seed = '',
  }) =>
      _get(
        'api/recommendations',
        (d) => RecommendationsResponse.fromJson(d as Map<String, dynamic>),
        query: {'limit': limit, 'exclude': exclude, 'tag': tag, 'seed': seed},
      );

  Future<bool> recordWatch(WatchEvent body) =>
      _ok(_dio.post('api/recommendations', data: body.toJson()));

  /// Warm the server's per-video stream extraction cache so a later tap plays
  /// fast. Requests a tiny (144p) manifest — the point is the getVideo/Piped
  /// extraction it triggers server-side, which is the cold-start cost. Best-effort.
  Future<void> warm(String videoId) async {
    try {
      await _dio.get('api/dash/$videoId', queryParameters: {'height': 144});
    } catch (_) {}
  }

  Future<ShortsResponse> shorts({int limit = 24, bool refresh = false}) => _get(
        'api/shorts',
        (d) => ShortsResponse.fromJson(d as Map<String, dynamic>),
        query: {'limit': limit, if (refresh) 'refresh': 1},
      );

  /// Mark a short as seen (dedup signal — fires on scroll-past, separate from the
  /// >=70% "watched" signal that feeds taste). Best-effort.
  Future<bool> markShortSeen(String videoId) =>
      _ok(_dio.post('api/shorts/seen', data: {'video_id': videoId}));

  /// The rec engine's inferred taste (tags, interest clusters, top creators) —
  /// backs the "Your data in Viewr" screen.
  Future<TasteData> taste() => _get(
      'api/taste', (d) => TasteData.fromJson(d as Map<String, dynamic>));

  // ── Video metadata / search ───────────────────────────────────────────────

  Future<VideoDetail> video(String id) => _get(
      'api/yt/videos/$id', (d) => VideoDetail.fromJson(d as Map<String, dynamic>));

  Future<DislikeInfo> dislikes(String id) => _get(
      'api/dislikes/$id', (d) => DislikeInfo.fromJson(d as Map<String, dynamic>));

  Future<List<SearchResult>> search(String query, {String type = 'all'}) => _get(
        'api/yt/search',
        (d) => _list(d).map(SearchResult.fromJson).toList(),
        query: {'q': query, 'type': type},
      );

  Future<Suggestions> suggestions(String query) => _get(
        'api/search/suggestions',
        (d) => Suggestions.fromJson(d as Map<String, dynamic>),
        query: {'q': query},
      );

  Future<ChipsResponse> chips() => _get(
      'api/chips', (d) => ChipsResponse.fromJson(d as Map<String, dynamic>));

  Future<VideosWrapper> exploreFeed(String category, {int page = 1}) => _get(
        'api/explore/feed',
        (d) => VideosWrapper.fromJson(d as Map<String, dynamic>),
        query: {'category': category, 'page': page},
      );

  Future<CardsResponse> cards(CardsRequest body) async {
    final res = await _dio.post('api/cards', data: body.toJson());
    return CardsResponse.fromJson(res.data as Map<String, dynamic>);
  }

  Future<CommentsResponse> comments(String videoId,
          {int limit = 20, String sort = 'top'}) =>
      _get(
        'api/comments/$videoId',
        (d) => CommentsResponse.fromJson(d as Map<String, dynamic>),
        query: {'limit': limit, 'sort': sort},
      );

  /// The seekable direct video + audio mp4 URLs for [videoId] at [height]
  /// (backend `/api/dash/{id}?height=N&format=json`).
  Future<StreamPairDto> streamPair(String videoId, int height) => _get(
        'api/dash/$videoId',
        (d) => StreamPairDto.fromJson(d as Map<String, dynamic>),
        query: {'height': height, 'format': 'json'},
      );

  // ── Progress ──────────────────────────────────────────────────────────────

  Future<Progress> progress(String videoId) => _get(
        'api/progress',
        (d) => Progress.fromJson(d as Map<String, dynamic>),
        query: {'video_id': videoId},
      );

  Future<bool> saveProgress(ProgressPost body) =>
      _ok(_dio.post('api/progress', data: body.toJson()));

  Future<Map<String, Progress>> progressBatch(BatchProgressRequest body) async {
    final res = await _dio.post('api/progress/batch', data: body.toJson());
    final map = (res.data as Map).cast<String, dynamic>();
    return map.map(
        (k, v) => MapEntry(k, Progress.fromJson(v as Map<String, dynamic>)));
  }

  // ── Subscriptions ─────────────────────────────────────────────────────────

  Future<List<Subscription>> subscriptions() => _get('api/subscriptions',
      (d) => _list(d).map(Subscription.fromJson).toList());

  Future<VideosWrapper> subscriptionsFeed({int page = 1}) => _get(
        'api/subscriptions/feed',
        (d) => VideosWrapper.fromJson(d as Map<String, dynamic>),
        query: {'page': page},
      );

  Future<SubscriptionStatus> subscriptionStatus(String channelId) => _get(
      'api/subscriptions/$channelId',
      (d) => SubscriptionStatus.fromJson(d as Map<String, dynamic>));

  Future<bool> subscribe(SubscribeBody body) =>
      _ok(_dio.post('api/subscriptions', data: body.toJson()));

  Future<bool> unsubscribe(String channelId) =>
      _ok(_dio.delete('api/subscriptions/$channelId'));

  Future<bool> setNotifyLevel(String channelId, NotifyLevelBody body) =>
      _ok(_dio.patch('api/subscriptions/$channelId', data: body.toJson()));

  // ── Channels ──────────────────────────────────────────────────────────────

  Future<ChannelInfo> channel(String id) => _get(
      'api/channels/$id', (d) => ChannelInfo.fromJson(d as Map<String, dynamic>));

  Future<VideosWrapper> channelVideos(String id,
          {String sort = 'latest', int page = 1}) =>
      _get(
        'api/channels/$id/videos',
        (d) => VideosWrapper.fromJson(d as Map<String, dynamic>),
        query: {'sort': sort, 'page': page},
      );

  Future<List<ChannelPlaylist>> channelPlaylists(String id) => _get(
        'api/channels/$id/playlists',
        (d) => _list(d).map(ChannelPlaylist.fromJson).toList(),
      );

  Future<List<Video>> ytPlaylistVideos(String id) => _get(
        'api/yt/playlists/$id',
        (d) => ((d as Map<String, dynamic>)['videos'] as List? ?? const [])
            .map((e) => Video.fromJson(e as Map<String, dynamic>))
            .toList(),
      );

  Future<VideosWrapper> channelLive(String id, {int page = 1}) => _get(
        'api/channels/$id/live',
        (d) => VideosWrapper.fromJson(d as Map<String, dynamic>),
        query: {'page': page},
      );

  // ── Library lists ─────────────────────────────────────────────────────────

  Future<List<HistoryRow>> history() =>
      _get('api/history', (d) => _list(d).map(HistoryRow.fromJson).toList());

  Future<List<SavedRow>> watchLater() =>
      _get('api/watch-later', (d) => _list(d).map(SavedRow.fromJson).toList());

  Future<List<SavedRow>> liked() =>
      _get('api/liked', (d) => _list(d).map(SavedRow.fromJson).toList());

  Future<List<Playlist>> playlists() =>
      _get('api/playlists', (d) => _list(d).map(Playlist.fromJson).toList());

  /// A playlist's videos (newest first). The endpoint returns
  /// `{...meta, items: [{video_id, title, author, length_seconds}]}`.
  Future<List<SavedRow>> playlistItems(int id) => _get(
        'api/playlists/$id',
        (d) => ((d as Map<String, dynamic>)['items'] as List? ?? const [])
            .map((e) => SavedRow.fromJson(e as Map<String, dynamic>))
            .toList(),
      );

  // ── Notifications ─────────────────────────────────────────────────────────

  Future<NotificationsResponse> notifications() => _get('api/notifications',
      (d) => NotificationsResponse.fromJson(d as Map<String, dynamic>));

  Future<bool> markNotificationsSeen() =>
      _ok(_dio.post('api/notifications'));

  // ── Toggles: likes / watch-later / playlists ──────────────────────────────

  Future<bool> like(SaveBody body) =>
      _ok(_dio.post('api/liked', data: body.toJson()));

  Future<bool> unlike(String videoId) => _ok(_dio.delete('api/liked/$videoId'));

  Future<bool> saveLater(SaveBody body) =>
      _ok(_dio.post('api/watch-later', data: body.toJson()));

  Future<bool> removeLater(String videoId) =>
      _ok(_dio.delete('api/watch-later/$videoId'));

  Future<List<PlaylistOption>> playlistsFor(String videoId) => _get(
        'api/playlists',
        (d) => _list(d).map(PlaylistOption.fromJson).toList(),
        query: {'video_id': videoId},
      );

  Future<bool> createPlaylist(CreatePlaylistBody body) =>
      _ok(_dio.post('api/playlists', data: body.toJson()));

  Future<bool> addToPlaylist(int id, SaveBody body) =>
      _ok(_dio.post('api/playlists/$id/items', data: body.toJson()));

  Future<bool> removeFromPlaylist(int id, String videoId) =>
      _ok(_dio.delete('api/playlists/$id/items/$videoId'));

  // ── Negative feedback (card "..." menu) ────────────────────────────────────
  // kind: 'not_interested' (needs video_id) | 'block_channel' (needs channel).
  Future<bool> feedback(
          {String? videoId, String? channel, required String kind}) =>
      _ok(_dio.post('api/feedback', data: {
        'video_id': videoId,
        'channel': channel,
        'kind': kind,
      }));
}
