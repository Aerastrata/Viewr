import 'package:json_annotation/json_annotation.dart';

import 'video.dart';

part 'library.g.dart';

// ── Library / progress rows (snake_case DB rows) ──────────────────────────────

@JsonSerializable(createToJson: false)
class HistoryRow {
  @JsonKey(name: 'video_id')
  final String videoId;
  final String? title;
  final String? channel;
  @JsonKey(name: 'watched_at')
  final String? watchedAt;
  @JsonKey(name: 'is_short')
  final bool isShort;
  const HistoryRow({
    required this.videoId,
    this.title,
    this.channel,
    this.watchedAt,
    this.isShort = false,
  });
  factory HistoryRow.fromJson(Map<String, dynamic> json) =>
      _$HistoryRowFromJson(json);
}

@JsonSerializable(createToJson: false)
class SavedRow {
  @JsonKey(name: 'video_id')
  final String videoId;
  final String? title;
  final String? author;
  @JsonKey(name: 'length_seconds')
  final int? lengthSeconds;
  const SavedRow({
    required this.videoId,
    this.title,
    this.author,
    this.lengthSeconds,
  });
  factory SavedRow.fromJson(Map<String, dynamic> json) =>
      _$SavedRowFromJson(json);
}

@JsonSerializable(createToJson: false)
class Subscription {
  @JsonKey(name: 'channel_id')
  final String channelId;
  final String? author;
  final String? avatar;
  const Subscription({required this.channelId, this.author, this.avatar});
  factory Subscription.fromJson(Map<String, dynamic> json) =>
      _$SubscriptionFromJson(json);
}

@JsonSerializable(createToJson: false)
class Playlist {
  final int id;
  final String title;
  final String? description;
  final String visibility;
  @JsonKey(name: 'item_count')
  final int itemCount;
  @JsonKey(name: 'cover_video_id')
  final String? coverVideoId;
  const Playlist({
    required this.id,
    this.title = '',
    this.description,
    this.visibility = 'private',
    this.itemCount = 0,
    this.coverVideoId,
  });
  factory Playlist.fromJson(Map<String, dynamic> json) =>
      _$PlaylistFromJson(json);
}

@JsonSerializable(createToJson: false)
class Progress {
  final double position;
  final double? duration;
  const Progress({this.position = 0.0, this.duration});
  factory Progress.fromJson(Map<String, dynamic> json) =>
      _$ProgressFromJson(json);
}

/// A creator's playlist card (`/api/channels/{id}/playlists`). Hand-parsed.
class ChannelPlaylist {
  final String playlistId;
  final String title;
  final String thumbnail;
  final int videoCount;
  const ChannelPlaylist({
    required this.playlistId,
    this.title = '',
    this.thumbnail = '',
    this.videoCount = 0,
  });
  factory ChannelPlaylist.fromJson(Map<String, dynamic> j) => ChannelPlaylist(
        playlistId: j['playlistId'] as String? ?? '',
        title: j['title'] as String? ?? '',
        thumbnail: j['playlistThumbnail'] as String? ?? '',
        videoCount: (j['videoCount'] as num?)?.toInt() ?? 0,
      );
}

@JsonSerializable(createFactory: false)
class BatchProgressRequest {
  final List<String> ids;
  const BatchProgressRequest({required this.ids});
  Map<String, dynamic> toJson() => _$BatchProgressRequestToJson(this);
}

@JsonSerializable(createToJson: false)
class ChannelInfo {
  final String authorId;
  final String author;
  final String authorUrl;
  final List<VideoThumbnail> authorThumbnails;
  final List<VideoThumbnail> authorBanners;
  final bool authorVerified;
  final String description;
  final int subCount;
  final List<String> tabs;
  const ChannelInfo({
    this.authorId = '',
    this.author = '',
    this.authorUrl = '',
    this.authorThumbnails = const [],
    this.authorBanners = const [],
    this.authorVerified = false,
    this.description = '',
    this.subCount = 0,
    this.tabs = const [],
  });
  factory ChannelInfo.fromJson(Map<String, dynamic> json) =>
      _$ChannelInfoFromJson(json);
}

@JsonSerializable(createFactory: false)
class WatchEvent {
  @JsonKey(name: 'video_id')
  final String videoId;
  final String? title;
  final String? channel;
  @JsonKey(name: 'is_short')
  final bool isShort;
  const WatchEvent({
    required this.videoId,
    this.title,
    this.channel,
    this.isShort = false,
  });
  Map<String, dynamic> toJson() => _$WatchEventToJson(this);
}

@JsonSerializable(createFactory: false)
class ProgressPost {
  @JsonKey(name: 'video_id')
  final String videoId;
  final double position;
  final double? duration;
  const ProgressPost({
    required this.videoId,
    required this.position,
    this.duration,
  });
  Map<String, dynamic> toJson() => _$ProgressPostToJson(this);
}

@JsonSerializable(createToJson: false)
class DislikeInfo {
  final int dislikes;
  const DislikeInfo({this.dislikes = 0});
  factory DislikeInfo.fromJson(Map<String, dynamic> json) =>
      _$DislikeInfoFromJson(json);
}

// ── Toggles (like / watch-later / subscribe / playlist items) ─────────────────

@JsonSerializable(includeIfNull: false, createFactory: false)
class SaveBody {
  @JsonKey(name: 'video_id')
  final String videoId;
  final String? title;
  final String? author;
  @JsonKey(name: 'length_seconds')
  final int? lengthSeconds;
  const SaveBody({
    required this.videoId,
    this.title,
    this.author,
    this.lengthSeconds,
  });
  Map<String, dynamic> toJson() => _$SaveBodyToJson(this);
}

@JsonSerializable(includeIfNull: false, createFactory: false)
class SubscribeBody {
  @JsonKey(name: 'channel_id')
  final String channelId;
  final String? author;
  final String? avatar;
  const SubscribeBody({required this.channelId, this.author, this.avatar});
  Map<String, dynamic> toJson() => _$SubscribeBodyToJson(this);
}

@JsonSerializable(createToJson: false)
class SubscriptionStatus {
  final bool subscribed;
  final String notifyLevel;
  const SubscriptionStatus({
    this.subscribed = false,
    this.notifyLevel = 'all',
  });
  factory SubscriptionStatus.fromJson(Map<String, dynamic> json) =>
      _$SubscriptionStatusFromJson(json);
}

@JsonSerializable(includeIfNull: false, createFactory: false)
class CreatePlaylistBody {
  final String title;
  final String? description;
  final String? visibility;
  const CreatePlaylistBody({
    required this.title,
    this.description,
    this.visibility,
  });
  Map<String, dynamic> toJson() => _$CreatePlaylistBodyToJson(this);
}

@JsonSerializable(createToJson: false)
class PlaylistOption {
  final int id;
  final String title;
  @JsonKey(name: 'item_count')
  final int itemCount;
  @JsonKey(name: 'has_video')
  final bool hasVideo;
  const PlaylistOption({
    required this.id,
    this.title = '',
    this.itemCount = 0,
    this.hasVideo = false,
  });
  factory PlaylistOption.fromJson(Map<String, dynamic> json) =>
      _$PlaylistOptionFromJson(json);
}

// ── Comments ───────────────────────────────────────────────────────────────────

@JsonSerializable(createToJson: false)
class Comment {
  final String author;
  final List<VideoThumbnail> authorThumbnails;
  final String authorId;
  final String content;
  final int published;
  final String publishedText;
  final int likeCount;
  final bool isPinned;
  const Comment({
    this.author = '',
    this.authorThumbnails = const [],
    this.authorId = '',
    this.content = '',
    this.published = 0,
    this.publishedText = '',
    this.likeCount = 0,
    this.isPinned = false,
  });
  factory Comment.fromJson(Map<String, dynamic> json) =>
      _$CommentFromJson(json);
}

@JsonSerializable(createToJson: false)
class CommentsResponse {
  final List<Comment> comments;
  final int? commentCount;
  final bool hasMore;
  const CommentsResponse({
    this.comments = const [],
    this.commentCount,
    this.hasMore = false,
  });
  factory CommentsResponse.fromJson(Map<String, dynamic> json) =>
      _$CommentsResponseFromJson(json);
}

// ── Notifications ──────────────────────────────────────────────────────────────

@JsonSerializable(createFactory: false)
class NotifyLevelBody {
  final String notifyLevel;
  const NotifyLevelBody({required this.notifyLevel});
  Map<String, dynamic> toJson() => _$NotifyLevelBodyToJson(this);
}

@JsonSerializable(createToJson: false)
class NotificationsResponse {
  final List<Video> videos;
  final int unseenCount;
  final String? seenAt;
  const NotificationsResponse({
    this.videos = const [],
    this.unseenCount = 0,
    this.seenAt,
  });
  factory NotificationsResponse.fromJson(Map<String, dynamic> json) =>
      _$NotificationsResponseFromJson(json);
}
