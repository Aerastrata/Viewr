import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';

import '../../../data/ui_video.dart';

/// A full vertical list of library videos — the "see all" destination behind a
/// shelf's arrow (History, Watch later, Liked) and the contents of an opened
/// playlist. YouTube-style rows: wide thumbnail with a duration badge, title +
/// channel beside it.
class LibraryListScreen extends StatelessWidget {
  const LibraryListScreen({
    super.key,
    required this.title,
    required this.future,
    required this.onOpenVideo,
  });

  final String title;
  final Future<List<UiVideo>> future;
  final void Function(String videoId) onOpenVideo;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text(title)),
      body: FutureBuilder<List<UiVideo>>(
        future: future,
        builder: (context, snap) {
          if (snap.connectionState != ConnectionState.done) {
            return const Center(child: CircularProgressIndicator());
          }
          final videos = snap.data ?? const <UiVideo>[];
          if (snap.hasError) {
            return const Center(child: Text("Couldn't load this list."));
          }
          if (videos.isEmpty) {
            return const Center(child: Text('Nothing here yet.'));
          }
          return ListView.builder(
            padding: const EdgeInsets.symmetric(vertical: 8),
            itemCount: videos.length,
            itemBuilder: (context, i) =>
                LibraryVideoRow(video: videos[i], onTap: onOpenVideo),
          );
        },
      ),
    );
  }
}

/// A YouTube-style horizontal video row (wide thumbnail + duration badge, title
/// and channel beside it). Shared by the flat library lists and grouped history.
class LibraryVideoRow extends StatelessWidget {
  const LibraryVideoRow({super.key, required this.video, required this.onTap});
  final UiVideo video;
  final void Function(String) onTap;

  @override
  Widget build(BuildContext context) {
    final subtitle = [
      if (video.author.isNotEmpty) video.author,
      if (video.meta.isNotEmpty) video.meta,
    ].join(' • ');
    return InkWell(
      onTap: () => onTap(video.videoId),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            ClipRRect(
              borderRadius: BorderRadius.circular(8),
              child: SizedBox(
                width: 160,
                child: AspectRatio(
                  aspectRatio: 16 / 9,
                  child: Stack(
                    fit: StackFit.expand,
                    children: [
                      video.thumbnailUrl.isEmpty
                          ? const ColoredBox(color: Color(0xFF1A1A1A))
                          : CachedNetworkImage(
                              imageUrl: video.thumbnailUrl,
                              fit: BoxFit.cover,
                              memCacheWidth: 480,
                              errorWidget: (_, __, ___) =>
                                  const ColoredBox(color: Color(0xFF1A1A1A)),
                            ),
                      if (video.lengthSeconds > 0)
                        Positioned(
                          right: 4,
                          bottom: 4,
                          child: Container(
                            padding: const EdgeInsets.symmetric(
                                horizontal: 4, vertical: 1),
                            decoration: BoxDecoration(
                              color: Colors.black.withValues(alpha: 0.8),
                              borderRadius: BorderRadius.circular(4),
                            ),
                            child: Text(
                              Media.durationLabel(video.lengthSeconds),
                              style: const TextStyle(
                                  color: Colors.white, fontSize: 11),
                            ),
                          ),
                        ),
                    ],
                  ),
                ),
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    video.title.isNotEmpty ? video.title : video.videoId,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                        fontSize: 14, fontWeight: FontWeight.w600),
                  ),
                  if (subtitle.isNotEmpty) ...[
                    const SizedBox(height: 4),
                    Text(
                      subtitle,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                          fontSize: 12,
                          color: Theme.of(context).colorScheme.onSurfaceVariant),
                    ),
                  ],
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
