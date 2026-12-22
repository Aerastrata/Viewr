import 'package:json_annotation/json_annotation.dart';

part 'video.g.dart';

// ── Recommendations (raw backend shape proxied by /api/recommendations) ────────

@JsonSerializable(createToJson: false)
class RecommendationsResponse {
  @JsonKey(name: 'video_ids')
  final List<String> videoIds;
  final String source;
  final List<RecCard?> cards;
  const RecommendationsResponse({
    this.videoIds = const [],
    this.source = '',
    this.cards = const [],
  });
  factory RecommendationsResponse.fromJson(Map<String, dynamic> json) =>
      _$RecommendationsResponseFromJson(json);
}

@JsonSerializable(createToJson: false)
class RecCard {
  final String videoId;
  final String title;
  final String author;
  final String authorId;
  final int? lengthSeconds;
  final String avatar;
  final String publishedText;
  final int? views;
  final int? published;
  const RecCard({
    required this.videoId,
    this.title = '',
    this.author = '',
    this.authorId = '',
    this.lengthSeconds,
    this.avatar = '',
    this.publishedText = '',
    this.views,
    this.published,
  });
  factory RecCard.fromJson(Map<String, dynamic> json) =>
      _$RecCardFromJson(json);
}

// ── Shorts shelf (/api/shorts) ─────────────────────────────────────────────────

@JsonSerializable(createToJson: false)
class ShortsResponse {
  final List<ShortCard> shorts;
  const ShortsResponse({this.shorts = const []});
  factory ShortsResponse.fromJson(Map<String, dynamic> json) =>
      _$ShortsResponseFromJson(json);
}

@JsonSerializable(createToJson: false)
class ShortCard {
  final String videoId;
  final String title;
  final String author;
  final String authorId;
  final String avatar;
  final String thumbnail;
  final int? views;
  const ShortCard({
    required this.videoId,
    this.title = '',
    this.author = '',
    this.authorId = '',
    this.avatar = '',
    this.thumbnail = '',
    this.views,
  });
  factory ShortCard.fromJson(Map<String, dynamic> json) =>
      _$ShortCardFromJson(json);
}

// ── Canonical video metadata (/api/yt/...) ────────────────────────────────────

@JsonSerializable(createToJson: false)
class VideoThumbnail {
  final String quality;
  final String url;
  final int width;
  final int height;
  const VideoThumbnail({
    this.quality = '',
    this.url = '',
    this.width = 0,
    this.height = 0,
  });
  factory VideoThumbnail.fromJson(Map<String, dynamic> json) =>
      _$VideoThumbnailFromJson(json);
}

@JsonSerializable(createToJson: false)
class Video {
  final String videoId;
  final String title;
  final String author;
  final String authorId;
  final String authorUrl;
  final List<VideoThumbnail> authorThumbnails;
  final List<VideoThumbnail> videoThumbnails;
  final String description;
  final int lengthSeconds;
  final int viewCount;
  final int published;
  final String publishedText;
  final bool liveNow;
  const Video({
    this.videoId = '',
    this.title = '',
    this.author = '',
    this.authorId = '',
    this.authorUrl = '',
    this.authorThumbnails = const [],
    this.videoThumbnails = const [],
    this.description = '',
    this.lengthSeconds = 0,
    this.viewCount = 0,
    this.published = 0,
    this.publishedText = '',
    this.liveNow = false,
  });
  factory Video.fromJson(Map<String, dynamic> json) => _$VideoFromJson(json);
}

@JsonSerializable(createToJson: false)
class VideoStream {
  final String url;
  final int itag;
  final String type;
  final String quality;
  final String qualityLabel;
  const VideoStream({
    this.url = '',
    this.itag = 0,
    this.type = '',
    this.quality = '',
    this.qualityLabel = '',
  });
  factory VideoStream.fromJson(Map<String, dynamic> json) =>
      _$VideoStreamFromJson(json);
}

@JsonSerializable(createToJson: false)
class VideoDetail {
  final String videoId;
  final String title;
  final String author;
  final String authorId;
  final List<VideoThumbnail> authorThumbnails;
  final List<VideoThumbnail> videoThumbnails;
  final String description;
  final int lengthSeconds;
  final int viewCount;
  final int published;
  final String publishedText;
  final bool liveNow;
  final int likeCount;
  final String subCountText;
  final String? hlsUrl;
  final List<VideoStream> adaptiveFormats;
  final List<VideoStream> formatStreams;
  final List<Video> recommendedVideos;
  const VideoDetail({
    this.videoId = '',
    this.title = '',
    this.author = '',
    this.authorId = '',
    this.authorThumbnails = const [],
    this.videoThumbnails = const [],
    this.description = '',
    this.lengthSeconds = 0,
    this.viewCount = 0,
    this.published = 0,
    this.publishedText = '',
    this.liveNow = false,
    this.likeCount = 0,
    this.subCountText = '',
    this.hlsUrl,
    this.adaptiveFormats = const [],
    this.formatStreams = const [],
    this.recommendedVideos = const [],
  });
  factory VideoDetail.fromJson(Map<String, dynamic> json) =>
      _$VideoDetailFromJson(json);
}

@JsonSerializable(createToJson: false)
class SearchResult {
  final String type;
  final String? videoId;
  final String? title;
  final String? author;
  final String? authorId;
  final List<VideoThumbnail> videoThumbnails;
  final int? lengthSeconds;
  final int? viewCount;
  final String? publishedText;
  final String? playlistId;
  final String? playlistThumbnail;
  final int? videoCount;
  const SearchResult({
    this.type = 'video',
    this.videoId,
    this.title,
    this.author,
    this.authorId,
    this.videoThumbnails = const [],
    this.lengthSeconds,
    this.viewCount,
    this.publishedText,
    this.playlistId,
    this.playlistThumbnail,
    this.videoCount,
  });
  factory SearchResult.fromJson(Map<String, dynamic> json) =>
      _$SearchResultFromJson(json);
}

@JsonSerializable(createToJson: false)
class Suggestions {
  final List<String> suggestions;
  const Suggestions({this.suggestions = const []});
  factory Suggestions.fromJson(Map<String, dynamic> json) =>
      _$SuggestionsFromJson(json);
}

@JsonSerializable(createToJson: false)
class ChipsResponse {
  final List<String> chips;
  const ChipsResponse({this.chips = const []});
  factory ChipsResponse.fromJson(Map<String, dynamic> json) =>
      _$ChipsResponseFromJson(json);
}

@JsonSerializable(createFactory: false)
class CardsRequest {
  @JsonKey(name: 'video_ids')
  final List<String> videoIds;
  const CardsRequest({required this.videoIds});
  Map<String, dynamic> toJson() => _$CardsRequestToJson(this);
}

@JsonSerializable(createToJson: false)
class CardsResponse {
  final Map<String, RecCard?> cards;
  const CardsResponse({this.cards = const {}});
  factory CardsResponse.fromJson(Map<String, dynamic> json) =>
      _$CardsResponseFromJson(json);
}

@JsonSerializable(createToJson: false)
class VideosWrapper {
  final List<Video> videos;
  final bool hasMore;
  const VideosWrapper({this.videos = const [], this.hasMore = false});
  factory VideosWrapper.fromJson(Map<String, dynamic> json) =>
      _$VideosWrapperFromJson(json);
}
