import 'package:intl/intl.dart';

import 'models/library.dart';
import 'models/video.dart';
import 'session.dart';

/// Flat, render-ready video used across all lists/grids. URLs are absolute.
class UiVideo {
  final String videoId;
  final String title;
  final String author;
  final String authorId;
  final int lengthSeconds;
  final String thumbnailUrl;
  final String avatarUrl;
  final String meta;
  final bool liveNow;

  /// ISO-8601 watched-at timestamp; only populated for history rows.
  final String watchedAt;

  /// True for vertical Shorts; history shows these in a per-day horizontal row.
  final bool isShort;

  const UiVideo({
    required this.videoId,
    required this.title,
    required this.author,
    this.authorId = '',
    this.lengthSeconds = 0,
    required this.thumbnailUrl,
    this.avatarUrl = '',
    this.meta = '',
    this.liveNow = false,
    this.watchedAt = '',
    this.isShort = false,
  });

  UiVideo copyWith({
    String? title,
    String? author,
    String? authorId,
    int? lengthSeconds,
    String? avatarUrl,
    String? meta,
  }) =>
      UiVideo(
        videoId: videoId,
        title: title ?? this.title,
        author: author ?? this.author,
        authorId: authorId ?? this.authorId,
        lengthSeconds: lengthSeconds ?? this.lengthSeconds,
        thumbnailUrl: thumbnailUrl,
        avatarUrl: avatarUrl ?? this.avatarUrl,
        meta: meta ?? this.meta,
        liveNow: liveNow,
        watchedAt: watchedAt,
        isShort: isShort,
      );

  /// Merge batched card metadata into a minimal row (library/history rows only
  /// carry id + title + author). Mirrors the web's resolveSavedRows.
  UiVideo mergeCard(RecCard? card) {
    if (card == null) return this;
    return copyWith(
      title: title.isEmpty ? card.title : title,
      author: author.isEmpty ? card.author : author,
      authorId: authorId.isEmpty ? card.authorId : authorId,
      lengthSeconds: lengthSeconds > 0 ? lengthSeconds : (card.lengthSeconds ?? 0),
      avatarUrl: avatarUrl.isEmpty ? Media.imageProxy(card.avatar) : avatarUrl,
      meta: meta.isEmpty
          ? Media.metaLine(
              card.views, Media.publishedLabel(card.publishedText, card.published))
          : meta,
    );
  }
}

/// URL resolution, image proxying, and label formatting. Ported from the Kotlin
/// `Media` object.
class Media {
  /// Resolve a possibly-relative API URL against the configured server.
  static String absolute(String? url) {
    if (url == null || url.isEmpty) return '';
    if (url.startsWith('http://') || url.startsWith('https://')) return url;
    final base = _stripTrailingSlash(session.baseUrl);
    return url.startsWith('/') ? '$base$url' : '$base/$url';
  }

  /// Route any image through the server's /api/image proxy, mirroring the web's
  /// toImageProxy. Piped returns internal authorities unreachable from the
  /// device, so we strip scheme+host and forward the path+query (carries host=).
  static String imageProxy(String? url) {
    if (url == null || url.isEmpty) return '';
    if (url.contains('/api/image')) return absolute(url);
    // Already a frontend image-proxy path (e.g. subscription avatars come as
    // relative `/api/invidious-image?path=…`) — just make it absolute; the old
    // logic dropped these (no `host=`, not http) so avatars fell back to initials.
    if (url.startsWith('/api/')) return absolute(url);
    final match =
        RegExp(r'^[a-z]+://[^/]*(/.*)$', caseSensitive: false).firstMatch(url);
    final String? stripped = match?.group(1);
    final path = stripped ?? (url.startsWith('/') ? url : null);
    if (path == null) return '';
    // The proxy only accepts piped-proxy paths carrying a host= param; hand
    // anything else (raw ggpht/googleusercontent avatars) straight to the loader.
    if (!path.contains('host=')) return url.startsWith('http') ? url : '';
    final enc = Uri.encodeQueryComponent(path);
    return absolute('/api/image?path=$enc');
  }

  /// Rebuild an unsigned maxres thumbnail proxied through the server, from the id.
  static String thumbFromId(String videoId) {
    final path = '/vi/$videoId/maxresdefault.jpg?host=i.ytimg.com';
    final enc = Uri.encodeQueryComponent(path);
    return absolute('/api/image?path=$enc');
  }

  static String durationLabel(int seconds) {
    if (seconds <= 0) return '';
    final h = seconds ~/ 3600;
    final m = (seconds % 3600) ~/ 60;
    final s = seconds % 60;
    String two(int n) => n.toString().padLeft(2, '0');
    return h > 0 ? '$h:${two(m)}:${two(s)}' : '$m:${two(s)}';
  }

  static String viewsLabel(int? views) {
    final v = views;
    if (v == null || v <= 0) return '';
    if (v >= 1000000000) return '${(v / 1000000000).toStringAsFixed(1)}B views';
    if (v >= 1000000) return '${(v / 1000000).toStringAsFixed(1)}M views';
    if (v >= 1000) return '${(v / 1000).toStringAsFixed(1)}K views';
    return '$v views';
  }

  /// Render an upload date as a relative age. Prefers the unix [epoch] (seconds)
  /// when present, else parses ISO-8601 [text]; falls back to [text] verbatim.
  static String publishedLabel(String? text, [int? epoch]) {
    DateTime? instant;
    if (epoch != null && epoch > 0) {
      instant = DateTime.fromMillisecondsSinceEpoch(epoch * 1000, isUtc: true);
    } else if (text != null && text.isNotEmpty) {
      instant = DateTime.tryParse(text);
    }
    if (instant != null) return _relativeAge(instant);
    return (text != null && text.isNotEmpty) ? text : '';
  }

  static String _relativeAge(DateTime then) {
    var secs = DateTime.now().toUtc().difference(then.toUtc()).inSeconds;
    if (secs < 0) secs = 0;
    final mins = secs ~/ 60;
    final hours = mins ~/ 60;
    final days = hours ~/ 24;
    final weeks = days ~/ 7;
    final months = days ~/ 30;
    final years = days ~/ 365;
    String unit(int n, String name) => '$n $name${n == 1 ? '' : 's'} ago';
    if (secs < 60) return 'just now';
    if (mins < 60) return unit(mins, 'minute');
    if (hours < 24) return unit(hours, 'hour');
    if (days < 7) return unit(days, 'day');
    if (weeks < 5) return unit(weeks, 'week');
    if (months < 12) return unit(months, 'month');
    return unit(years, 'year');
  }

  /// Compact count (50K, 1.6M) without a suffix — for the watch stat/action
  /// chips. Ported from the Kotlin `compactCount`.
  static String compact(int n) {
    if (n <= 0) return '0';
    if (n < 1000) return '$n';
    const units = ['K', 'M', 'B'];
    var v = n / 1000.0;
    var i = 0;
    while (v >= 1000 && i < units.length - 1) {
      v /= 1000;
      i++;
    }
    final s = v >= 100
        ? v.toStringAsFixed(0)
        : v.toStringAsFixed(1).replaceAll(RegExp(r'\.0$'), '');
    return '$s${units[i]}';
  }

  /// Date only (e.g. "4 Sept 2025") for the watch stat chip. Ported from Kotlin
  /// `dateLabel`.
  static String dateLabel(int published, String publishedText) {
    if (published > 0) {
      final d = DateTime.fromMillisecondsSinceEpoch(published * 1000, isUtc: true)
          .toLocal();
      return DateFormat('d MMM yyyy').format(d);
    }
    return publishedText.split('T').first.trim();
  }

  /// Very light HTML → plain text for descriptions/comments until a proper rich
  /// renderer is added.
  static String stripHtml(String html) => html
      .replaceAll(RegExp(r'<br\s*/?>', caseSensitive: false), '\n')
      .replaceAll(RegExp(r'<[^>]+>'), '')
      .replaceAll('&amp;', '&')
      .replaceAll('&lt;', '<')
      .replaceAll('&gt;', '>')
      .replaceAll('&quot;', '"')
      .replaceAll('&#39;', "'")
      .trim();

  static String metaLine(int? views, String? published) => [
        viewsLabel(views),
        (published != null && published.isNotEmpty) ? published : '',
      ].where((s) => s.isNotEmpty).join(' • ');

  static String _stripTrailingSlash(String s) =>
      s.endsWith('/') ? s.substring(0, s.length - 1) : s;
}

// ── Mappers: raw DTOs → UiVideo ─────────────────────────────────────────────

extension RecCardUi on RecCard {
  UiVideo toUi() => UiVideo(
        videoId: videoId,
        title: title,
        author: author,
        authorId: authorId,
        lengthSeconds: lengthSeconds ?? 0,
        thumbnailUrl: Media.thumbFromId(videoId),
        avatarUrl: Media.imageProxy(avatar),
        meta: Media.metaLine(views, Media.publishedLabel(publishedText, published)),
      );
}

extension VideoUi on Video {
  UiVideo toUi() => UiVideo(
        videoId: videoId,
        title: title,
        author: author,
        authorId: authorId,
        lengthSeconds: lengthSeconds,
        thumbnailUrl: videoThumbnails.isNotEmpty
            ? Media.imageProxy(videoThumbnails.first.url)
            : Media.thumbFromId(videoId),
        avatarUrl: authorThumbnails.isNotEmpty
            ? Media.imageProxy(authorThumbnails.first.url)
            : '',
        meta: Media.metaLine(viewCount, Media.publishedLabel(publishedText, published)),
        liveNow: liveNow,
      );
}

extension VideoDetailUi on VideoDetail {
  UiVideo toUi() => UiVideo(
        videoId: videoId,
        title: title,
        author: author,
        authorId: authorId,
        lengthSeconds: lengthSeconds,
        thumbnailUrl: videoThumbnails.isNotEmpty
            ? Media.imageProxy(videoThumbnails.first.url)
            : Media.thumbFromId(videoId),
        avatarUrl: authorThumbnails.isNotEmpty
            ? Media.imageProxy(authorThumbnails.first.url)
            : '',
        meta: Media.metaLine(viewCount, Media.publishedLabel(publishedText, published)),
        liveNow: liveNow,
      );

  List<UiVideo> relatedUi() => recommendedVideos.map((v) => v.toUi()).toList();
}

extension SearchResultUi on SearchResult {
  UiVideo? toUiOrNull() {
    if (type != 'video' || videoId == null || videoId!.isEmpty) return null;
    return UiVideo(
      videoId: videoId!,
      title: title ?? '',
      author: author ?? '',
      authorId: authorId ?? '',
      lengthSeconds: lengthSeconds ?? 0,
      thumbnailUrl: videoThumbnails.isNotEmpty
          ? Media.imageProxy(videoThumbnails.first.url)
          : Media.thumbFromId(videoId!),
      meta: Media.metaLine(viewCount, Media.publishedLabel(publishedText)),
    );
  }
}

extension HistoryRowUi on HistoryRow {
  UiVideo toUi() => UiVideo(
        videoId: videoId,
        title: title ?? '',
        author: channel ?? '',
        thumbnailUrl: Media.thumbFromId(videoId),
        watchedAt: watchedAt ?? '',
        isShort: isShort,
      );
}

extension SavedRowUi on SavedRow {
  UiVideo toUi() => UiVideo(
        videoId: videoId,
        title: title ?? '',
        author: author ?? '',
        lengthSeconds: lengthSeconds ?? 0,
        thumbnailUrl: Media.thumbFromId(videoId),
      );
}
