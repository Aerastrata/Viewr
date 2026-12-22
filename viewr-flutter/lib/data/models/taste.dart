/// The rec engine's inferred taste for a profile (`/api/taste`) — powers the
/// "Your data in Viewr" screen. Hand-parsed to avoid a codegen pass.
class TasteData {
  final List<TasteTag> tags;
  final List<InterestCluster> interests;
  final List<TasteCreator> creators;
  final int videos;
  final int tagged;
  final bool enabled;

  const TasteData({
    this.tags = const [],
    this.interests = const [],
    this.creators = const [],
    this.videos = 0,
    this.tagged = 0,
    this.enabled = false,
  });

  factory TasteData.fromJson(Map<String, dynamic> j) => TasteData(
        tags: _list(j['tags']).map(TasteTag.fromJson).toList(),
        interests: _list(j['interests']).map(InterestCluster.fromJson).toList(),
        creators: _list(j['creators']).map(TasteCreator.fromJson).toList(),
        videos: (j['videos'] as num?)?.toInt() ?? 0,
        tagged: (j['tagged'] as num?)?.toInt() ?? 0,
        enabled: j['enabled'] == true,
      );
}

class TasteTag {
  final String tag;
  final int count;
  final double weight;
  const TasteTag(this.tag, this.count, this.weight);
  factory TasteTag.fromJson(Map<String, dynamic> j) => TasteTag(
        j['tag'] as String? ?? '',
        (j['count'] as num?)?.toInt() ?? 0,
        (j['weight'] as num?)?.toDouble() ?? 0,
      );
}

class CountItem {
  final String name;
  final int count;
  const CountItem(this.name, this.count);
  factory CountItem.fromJson(Map<String, dynamic> j) =>
      CountItem(j['name'] as String? ?? '', (j['count'] as num?)?.toInt() ?? 0);
}

class TasteVideo {
  final String videoId;
  final String title;
  const TasteVideo(this.videoId, this.title);
  factory TasteVideo.fromJson(Map<String, dynamic> j) => TasteVideo(
      j['videoId'] as String? ?? '', j['title'] as String? ?? '');
}

class InterestCluster {
  final int id;
  final String label;
  final int size;
  final double weight;
  final List<CountItem> tags;
  final List<CountItem> channels;
  final List<TasteVideo> videos;
  const InterestCluster({
    required this.id,
    required this.label,
    required this.size,
    required this.weight,
    this.tags = const [],
    this.channels = const [],
    this.videos = const [],
  });
  factory InterestCluster.fromJson(Map<String, dynamic> j) => InterestCluster(
        id: (j['id'] as num?)?.toInt() ?? 0,
        label: j['label'] as String? ?? '',
        size: (j['size'] as num?)?.toInt() ?? 0,
        weight: (j['weight'] as num?)?.toDouble() ?? 0,
        tags: _list(j['tags']).map(CountItem.fromJson).toList(),
        channels: _list(j['channels']).map(CountItem.fromJson).toList(),
        videos: _list(j['videos']).map(TasteVideo.fromJson).toList(),
      );
}

class TasteCreator {
  final String channel;
  final String channelId;
  final String avatar;
  final int count;
  final bool subscribed;
  const TasteCreator({
    required this.channel,
    required this.channelId,
    required this.avatar,
    required this.count,
    required this.subscribed,
  });
  factory TasteCreator.fromJson(Map<String, dynamic> j) => TasteCreator(
        channel: j['channel'] as String? ?? '',
        channelId: j['channelId'] as String? ?? '',
        avatar: j['avatar'] as String? ?? '',
        count: (j['count'] as num?)?.toInt() ?? 0,
        subscribed: j['subscribed'] == true,
      );
}

List<Map<String, dynamic>> _list(dynamic v) => (v as List? ?? const [])
    .whereType<Map>()
    .map((e) => e.cast<String, dynamic>())
    .toList();
