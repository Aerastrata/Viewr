import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import '../../../data/ui_video.dart';
import 'library_list_screen.dart';

/// Watch history grouped into Today / Yesterday / weekday / date sections (as the
/// Kotlin app did it). Within a day, shorts get their own horizontal shelf above
/// the regular rows, so a binge of vertical clips doesn't bury full videos.
class HistoryScreen extends StatelessWidget {
  const HistoryScreen({
    super.key,
    required this.future,
    required this.onOpenVideo,
  });

  final Future<List<UiVideo>> future;
  final void Function(String videoId) onOpenVideo;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('History')),
      body: FutureBuilder<List<UiVideo>>(
        future: future,
        builder: (context, snap) {
          if (snap.connectionState != ConnectionState.done) {
            return const Center(child: CircularProgressIndicator());
          }
          if (snap.hasError) {
            return const Center(child: Text("Couldn't load your history."));
          }
          final videos = snap.data ?? const <UiVideo>[];
          if (videos.isEmpty) {
            return const Center(child: Text('No watch history yet.'));
          }
          return _GroupedList(videos: videos, onOpenVideo: onOpenVideo);
        },
      ),
    );
  }
}

class _Group {
  _Group(this.label);
  final String label;
  final List<UiVideo> items = [];
}

class _GroupedList extends StatelessWidget {
  const _GroupedList({required this.videos, required this.onOpenVideo});
  final List<UiVideo> videos;
  final void Function(String) onOpenVideo;

  @override
  Widget build(BuildContext context) {
    // Rows arrive newest-first, so a single pass groups same-day rows contiguously.
    final groups = <_Group>[];
    for (final v in videos) {
      final label = _dayLabel(v.watchedAt);
      if (groups.isEmpty || groups.last.label != label) {
        groups.add(_Group(label));
      }
      groups.last.items.add(v);
    }

    return ListView(
      padding: const EdgeInsets.symmetric(vertical: 8),
      children: [
        for (final g in groups) ..._section(context, g),
      ],
    );
  }

  List<Widget> _section(BuildContext context, _Group g) {
    final shorts = g.items.where((v) => v.isShort).toList();
    final regular = g.items.where((v) => !v.isShort).toList();
    return [
      Padding(
        padding: const EdgeInsets.fromLTRB(12, 12, 12, 4),
        child: Text(g.label,
            style:
                const TextStyle(fontSize: 15, fontWeight: FontWeight.w600)),
      ),
      if (shorts.isNotEmpty) _ShortsShelf(shorts: shorts, onOpen: onOpenVideo),
      for (final v in regular)
        LibraryVideoRow(video: v, onTap: onOpenVideo),
    ];
  }
}

/// A day's shorts as a compact horizontal 9:16 shelf.
class _ShortsShelf extends StatelessWidget {
  const _ShortsShelf({required this.shorts, required this.onOpen});
  final List<UiVideo> shorts;
  final void Function(String) onOpen;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: 200,
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
        itemCount: shorts.length,
        separatorBuilder: (_, _) => const SizedBox(width: 10),
        itemBuilder: (context, i) {
          final v = shorts[i];
          return InkWell(
            onTap: () => onOpen(v.videoId),
            child: SizedBox(
              width: 112,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  ClipRRect(
                    borderRadius: BorderRadius.circular(10),
                    child: AspectRatio(
                      aspectRatio: 9 / 16,
                      child: v.thumbnailUrl.isEmpty
                          ? const ColoredBox(color: Color(0xFF1A1A1A))
                          : CachedNetworkImage(
                              imageUrl: v.thumbnailUrl,
                              fit: BoxFit.cover,
                              memCacheWidth: 240,
                              errorWidget: (_, _, _) =>
                                  const ColoredBox(color: Color(0xFF1A1A1A)),
                            ),
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    v.title.isNotEmpty ? v.title : v.videoId,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontSize: 11),
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }
}

/// Today / Yesterday / weekday (2–6 days) / "d MMM yyyy" for older; blank → Earlier.
String _dayLabel(String iso) {
  if (iso.isEmpty) return 'Earlier';
  final dt = DateTime.tryParse(iso)?.toLocal();
  if (dt == null) return 'Earlier';
  final date = DateTime(dt.year, dt.month, dt.day);
  final now = DateTime.now();
  final today = DateTime(now.year, now.month, now.day);
  final days = today.difference(date).inDays;
  if (days <= 0) return 'Today';
  if (days == 1) return 'Yesterday';
  if (days <= 6) return DateFormat('EEEE').format(dt);
  return DateFormat('d MMM yyyy').format(dt);
}
