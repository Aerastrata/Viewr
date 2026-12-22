// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'library.dart';

// **************************************************************************
// JsonSerializableGenerator
// **************************************************************************

HistoryRow _$HistoryRowFromJson(Map<String, dynamic> json) => HistoryRow(
  videoId: json['video_id'] as String,
  title: json['title'] as String?,
  channel: json['channel'] as String?,
  watchedAt: json['watched_at'] as String?,
  isShort: json['is_short'] as bool? ?? false,
);

SavedRow _$SavedRowFromJson(Map<String, dynamic> json) => SavedRow(
  videoId: json['video_id'] as String,
  title: json['title'] as String?,
  author: json['author'] as String?,
  lengthSeconds: (json['length_seconds'] as num?)?.toInt(),
);

Subscription _$SubscriptionFromJson(Map<String, dynamic> json) => Subscription(
  channelId: json['channel_id'] as String,
  author: json['author'] as String?,
  avatar: json['avatar'] as String?,
);

Playlist _$PlaylistFromJson(Map<String, dynamic> json) => Playlist(
  id: (json['id'] as num).toInt(),
  title: json['title'] as String? ?? '',
  description: json['description'] as String?,
  visibility: json['visibility'] as String? ?? 'private',
  itemCount: (json['item_count'] as num?)?.toInt() ?? 0,
  coverVideoId: json['cover_video_id'] as String?,
);

Progress _$ProgressFromJson(Map<String, dynamic> json) => Progress(
  position: (json['position'] as num?)?.toDouble() ?? 0.0,
  duration: (json['duration'] as num?)?.toDouble(),
);

Map<String, dynamic> _$BatchProgressRequestToJson(
  BatchProgressRequest instance,
) => <String, dynamic>{'ids': instance.ids};

ChannelInfo _$ChannelInfoFromJson(Map<String, dynamic> json) => ChannelInfo(
  authorId: json['authorId'] as String? ?? '',
  author: json['author'] as String? ?? '',
  authorUrl: json['authorUrl'] as String? ?? '',
  authorThumbnails:
      (json['authorThumbnails'] as List<dynamic>?)
          ?.map((e) => VideoThumbnail.fromJson(e as Map<String, dynamic>))
          .toList() ??
      const [],
  authorBanners:
      (json['authorBanners'] as List<dynamic>?)
          ?.map((e) => VideoThumbnail.fromJson(e as Map<String, dynamic>))
          .toList() ??
      const [],
  authorVerified: json['authorVerified'] as bool? ?? false,
  description: json['description'] as String? ?? '',
  subCount: (json['subCount'] as num?)?.toInt() ?? 0,
  tabs:
      (json['tabs'] as List<dynamic>?)?.map((e) => e as String).toList() ??
      const [],
);

Map<String, dynamic> _$WatchEventToJson(WatchEvent instance) =>
    <String, dynamic>{
      'video_id': instance.videoId,
      'title': instance.title,
      'channel': instance.channel,
      'is_short': instance.isShort,
    };

Map<String, dynamic> _$ProgressPostToJson(ProgressPost instance) =>
    <String, dynamic>{
      'video_id': instance.videoId,
      'position': instance.position,
      'duration': instance.duration,
    };

DislikeInfo _$DislikeInfoFromJson(Map<String, dynamic> json) =>
    DislikeInfo(dislikes: (json['dislikes'] as num?)?.toInt() ?? 0);

Map<String, dynamic> _$SaveBodyToJson(SaveBody instance) => <String, dynamic>{
  'video_id': instance.videoId,
  'title': ?instance.title,
  'author': ?instance.author,
  'length_seconds': ?instance.lengthSeconds,
};

Map<String, dynamic> _$SubscribeBodyToJson(SubscribeBody instance) =>
    <String, dynamic>{
      'channel_id': instance.channelId,
      'author': ?instance.author,
      'avatar': ?instance.avatar,
    };

SubscriptionStatus _$SubscriptionStatusFromJson(Map<String, dynamic> json) =>
    SubscriptionStatus(
      subscribed: json['subscribed'] as bool? ?? false,
      notifyLevel: json['notifyLevel'] as String? ?? 'all',
    );

Map<String, dynamic> _$CreatePlaylistBodyToJson(CreatePlaylistBody instance) =>
    <String, dynamic>{
      'title': instance.title,
      'description': ?instance.description,
      'visibility': ?instance.visibility,
    };

PlaylistOption _$PlaylistOptionFromJson(Map<String, dynamic> json) =>
    PlaylistOption(
      id: (json['id'] as num).toInt(),
      title: json['title'] as String? ?? '',
      itemCount: (json['item_count'] as num?)?.toInt() ?? 0,
      hasVideo: json['has_video'] as bool? ?? false,
    );

Comment _$CommentFromJson(Map<String, dynamic> json) => Comment(
  author: json['author'] as String? ?? '',
  authorThumbnails:
      (json['authorThumbnails'] as List<dynamic>?)
          ?.map((e) => VideoThumbnail.fromJson(e as Map<String, dynamic>))
          .toList() ??
      const [],
  authorId: json['authorId'] as String? ?? '',
  content: json['content'] as String? ?? '',
  published: (json['published'] as num?)?.toInt() ?? 0,
  publishedText: json['publishedText'] as String? ?? '',
  likeCount: (json['likeCount'] as num?)?.toInt() ?? 0,
  isPinned: json['isPinned'] as bool? ?? false,
);

CommentsResponse _$CommentsResponseFromJson(Map<String, dynamic> json) =>
    CommentsResponse(
      comments:
          (json['comments'] as List<dynamic>?)
              ?.map((e) => Comment.fromJson(e as Map<String, dynamic>))
              .toList() ??
          const [],
      commentCount: (json['commentCount'] as num?)?.toInt(),
      hasMore: json['hasMore'] as bool? ?? false,
    );

Map<String, dynamic> _$NotifyLevelBodyToJson(NotifyLevelBody instance) =>
    <String, dynamic>{'notifyLevel': instance.notifyLevel};

NotificationsResponse _$NotificationsResponseFromJson(
  Map<String, dynamic> json,
) => NotificationsResponse(
  videos:
      (json['videos'] as List<dynamic>?)
          ?.map((e) => Video.fromJson(e as Map<String, dynamic>))
          .toList() ??
      const [],
  unseenCount: (json['unseenCount'] as num?)?.toInt() ?? 0,
  seenAt: json['seenAt'] as String?,
);
