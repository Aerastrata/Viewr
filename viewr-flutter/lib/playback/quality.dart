/// A selectable playback quality for a video. HD tiers resolve to a seekable
/// direct video mp4 + a separate audio mp4 (fetched by [height] from the
/// backend's `?format=json` endpoint). The progressive "Auto" tier carries a
/// ready-to-play muxed URL in [progressiveUrl] (audio already included).
class PlaybackOption {
  final String label;

  /// Sort key / requested vertical pixels. 0 for the progressive "Auto" tier.
  final int height;

  /// Non-null only for the progressive tier: a muxed URL that plays directly
  /// (no separate audio track). HD tiers leave this null and resolve by height.
  final String? progressiveUrl;

  const PlaybackOption({
    required this.label,
    required this.height,
    this.progressiveUrl,
  });

  bool get isProgressive => progressiveUrl != null;
}

/// A concrete pair of stream URLs for the player: a video URL and, when the
/// video is a video-only mp4, the matching external [audio] URL (null for a
/// progressive/muxed stream).
class StreamSources {
  final String video;
  final String? audio;
  const StreamSources({required this.video, this.audio});
}

/// Backend `?format=json` response: the raw (proxied) video + audio mp4 URLs.
class StreamPairDto {
  final String video;
  final String audio;
  final int height;
  final int duration;
  const StreamPairDto({
    required this.video,
    required this.audio,
    this.height = 0,
    this.duration = 0,
  });
  factory StreamPairDto.fromJson(Map<String, dynamic> j) => StreamPairDto(
        video: j['video'] as String? ?? '',
        audio: j['audio'] as String? ?? '',
        height: (j['height'] as num?)?.toInt() ?? 0,
        duration: (j['duration'] as num?)?.toInt() ?? 0,
      );
}
