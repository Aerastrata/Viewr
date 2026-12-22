import 'package:dio/dio.dart';

/// A SponsorBlock segment to skip (times in seconds).
class SponsorSegment {
  const SponsorSegment(this.category, this.start, this.end);
  final String category;
  final double start;
  final double end;
}

/// Fetches SponsorBlock segments for a video from the public community API.
///
/// Uses a dedicated Dio with NO base URL and NO interceptors — the request goes
/// straight to sponsor.ajay.app and must never carry Viewr's bearer token or hit
/// the Viewr server. Fail-open by design: any error/timeout yields an empty list
/// so playback is never delayed or broken by SponsorBlock being slow or down.
class SponsorBlockService {
  SponsorBlockService([Dio? dio])
      : _dio = dio ??
            Dio(BaseOptions(
              connectTimeout: const Duration(seconds: 4),
              receiveTimeout: const Duration(seconds: 4),
              // SponsorBlock expects repeated `category=` params, not `category[]=`.
              listFormat: ListFormat.multi,
            ));

  final Dio _dio;
  static const _endpoint = 'https://sponsor.ajay.app/api/skipSegments';

  Future<List<SponsorSegment>> fetch(String videoId, List<String> categories) async {
    if (videoId.isEmpty || categories.isEmpty) return const [];
    try {
      final res = await _dio.get<Object?>(
        _endpoint,
        queryParameters: {'videoID': videoId, 'category': categories},
      );
      final data = res.data;
      if (data is! List) return const [];
      final out = <SponsorSegment>[];
      for (final e in data) {
        if (e is! Map) continue;
        final seg = e['segment'];
        final cat = e['category'];
        if (seg is List && seg.length == 2 && cat is String) {
          final start = (seg[0] as num).toDouble();
          final end = (seg[1] as num).toDouble();
          if (end > start) out.add(SponsorSegment(cat, start, end));
        }
      }
      return out;
    } catch (_) {
      return const []; // fail-open
    }
  }
}
