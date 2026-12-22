// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'video.dart';

// **************************************************************************
// JsonSerializableGenerator
// **************************************************************************

RecommendationsResponse _$RecommendationsResponseFromJson(
  Map<String, dynamic> json,
) => RecommendationsResponse(
  videoIds:
      (json['video_ids'] as List<dynamic>?)?.map((e) => e as String).toList() ??
      const [],
  source: json['source'] as String? ?? '',
  cards:
      (json['cards'] as List<dynamic>?)
          ?.map(
            (e) =>
                e == null ? null : RecCard.fromJson(e as Map<String, dynamic>),
          )
          .toList() ??
      const [],
);

RecCard _$RecCardFromJson(Map<String, dynamic> json) => RecCard(
  videoId: json['videoId'] as String,
  title: json['title'] as String? ?? '',
  author: json['author'] as String? ?? '',
  authorId: json['authorId'] as String? ?? '',
  lengthSeconds: (json['lengthSeconds'] as num?)?.toInt(),
  avatar: json['avatar'] as String? ?? '',
  publishedText: json['publishedText'] as String? ?? '',
  views: (json['views'] as num?)?.toInt(),
  published: (json['published'] as num?)?.toInt(),
);

ShortsResponse _$ShortsResponseFromJson(Map<String, dynamic> json) =>
    ShortsResponse(
      shorts:
          (json['shorts'] as List<dynamic>?)
              ?.map((e) => ShortCard.fromJson(e as Map<String, dynamic>))
              .toList() ??
          const [],
    );

ShortCard _$ShortCardFromJson(Map<String, dynamic> json) => ShortCard(
  videoId: json['videoId'] as String,
  title: json['title'] as String? ?? '',
  author: json['author'] as String? ?? '',
  authorId: json['authorId'] as String? ?? '',
  avatar: json['avatar'] as String? ?? '',
  thumbnail: json['thumbnail'] as String? ?? '',
  views: (json['views'] as num?)?.toInt(),
);

VideoThumbnail _$VideoThumbnailFromJson(Map<String, dynamic> json) =>
    VideoThumbnail(
      quality: json['quality'] as String? ?? '',
      url: json['url'] as String? ?? '',
      width: (json['width'] as num?)?.toInt() ?? 0,
      height: (json['height'] as num?)?.toInt() ?? 0,
    );

Video _$VideoFromJson(Map<String, dynamic> json) => Video(
  videoId: json['videoId'] as String? ?? '',
  title: json['title'] as String? ?? '',
  author: json['author'] as String? ?? '',
  authorId: json['authorId'] as String? ?? '',
  authorUrl: json['authorUrl'] as String? ?? '',
  authorThumbnails:
      (json['authorThumbnails'] as List<dynamic>?)
          ?.map((e) => VideoThumbnail.fromJson(e as Map<String, dynamic>))
          .toList() ??
      const [],
  videoThumbnails:
      (json['videoThumbnails'] as List<dynamic>?)
          ?.map((e) => VideoThumbnail.fromJson(e as Map<String, dynamic>))
          .toList() ??
      const [],
  description: json['description'] as String? ?? '',
  lengthSeconds: (json['lengthSeconds'] as num?)?.toInt() ?? 0,
  viewCount: (json['viewCount'] as num?)?.toInt() ?? 0,
  published: (json['published'] as num?)?.toInt() ?? 0,
  publishedText: json['publishedText'] as String? ?? '',
  liveNow: json['liveNow'] as bool? ?? false,
);

VideoStream _$VideoStreamFromJson(Map<String, dynamic> json) => VideoStream(
  url: json['url'] as String? ?? '',
  itag: (json['itag'] as num?)?.toInt() ?? 0,
  type: json['type'] as String? ?? '',
  quality: json['quality'] as String? ?? '',
  qualityLabel: json['qualityLabel'] as String? ?? '',
);

VideoDetail _$VideoDetailFromJson(Map<String, dynamic> json) => VideoDetail(
  videoId: json['videoId'] as String? ?? '',
  title: json['title'] as String? ?? '',
  author: json['author'] as String? ?? '',
  authorId: json['authorId'] as String? ?? '',
  authorThumbnails:
      (json['authorThumbnails'] as List<dynamic>?)
          ?.map((e) => VideoThumbnail.fromJson(e as Map<String, dynamic>))
          .toList() ??
      const [],
  videoThumbnails:
      (json['videoThumbnails'] as List<dynamic>?)
          ?.map((e) => VideoThumbnail.fromJson(e as Map<String, dynamic>))
          .toList() ??
      const [],
  description: json['description'] as String? ?? '',
  lengthSeconds: (json['lengthSeconds'] as num?)?.toInt() ?? 0,
  viewCount: (json['viewCount'] as num?)?.toInt() ?? 0,
  published: (json['published'] as num?)?.toInt() ?? 0,
  publishedText: json['publishedText'] as String? ?? '',
  liveNow: json['liveNow'] as bool? ?? false,
  likeCount: (json['likeCount'] as num?)?.toInt() ?? 0,
  subCountText: json['subCountText'] as String? ?? '',
  hlsUrl: json['hlsUrl'] as String?,
  adaptiveFormats:
      (json['adaptiveFormats'] as List<dynamic>?)
          ?.map((e) => VideoStream.fromJson(e as Map<String, dynamic>))
          .toList() ??
      const [],
  formatStreams:
      (json['formatStreams'] as List<dynamic>?)
          ?.map((e) => VideoStream.fromJson(e as Map<String, dynamic>))
          .toList() ??
      const [],
  recommendedVideos:
      (json['recommendedVideos'] as List<dynamic>?)
          ?.map((e) => Video.fromJson(e as Map<String, dynamic>))
          .toList() ??
      const [],
);

SearchResult _$SearchResultFromJson(Map<String, dynamic> json) => SearchResult(
  type: json['type'] as String? ?? 'video',
  videoId: json['videoId'] as String?,
  title: json['title'] as String?,
  author: json['author'] as String?,
  authorId: json['authorId'] as String?,
  videoThumbnails:
      (json['videoThumbnails'] as List<dynamic>?)
          ?.map((e) => VideoThumbnail.fromJson(e as Map<String, dynamic>))
          .toList() ??
      const [],
  lengthSeconds: (json['lengthSeconds'] as num?)?.toInt(),
  viewCount: (json['viewCount'] as num?)?.toInt(),
  publishedText: json['publishedText'] as String?,
  playlistId: json['playlistId'] as String?,
  playlistThumbnail: json['playlistThumbnail'] as String?,
  videoCount: (json['videoCount'] as num?)?.toInt(),
);

Suggestions _$SuggestionsFromJson(Map<String, dynamic> json) => Suggestions(
  suggestions:
      (json['suggestions'] as List<dynamic>?)
          ?.map((e) => e as String)
          .toList() ??
      const [],
);

ChipsResponse _$ChipsResponseFromJson(Map<String, dynamic> json) =>
    ChipsResponse(
      chips:
          (json['chips'] as List<dynamic>?)?.map((e) => e as String).toList() ??
          const [],
    );

Map<String, dynamic> _$CardsRequestToJson(CardsRequest instance) =>
    <String, dynamic>{'video_ids': instance.videoIds};

CardsResponse _$CardsResponseFromJson(Map<String, dynamic> json) =>
    CardsResponse(
      cards:
          (json['cards'] as Map<String, dynamic>?)?.map(
            (k, e) => MapEntry(
              k,
              e == null ? null : RecCard.fromJson(e as Map<String, dynamic>),
            ),
          ) ??
          const {},
    );

VideosWrapper _$VideosWrapperFromJson(Map<String, dynamic> json) =>
    VideosWrapper(
      videos:
          (json['videos'] as List<dynamic>?)
              ?.map((e) => Video.fromJson(e as Map<String, dynamic>))
              .toList() ??
          const [],
      hasMore: json['hasMore'] as bool? ?? false,
    );
