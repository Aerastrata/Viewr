import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers.dart';
import '../../../data/models/library.dart';
import '../../../data/ui_video.dart';
import '../explore/explore_screen.dart' show TabHeader;
import 'history_screen.dart';
import 'library_list_screen.dart';

final _historyProvider = FutureProvider.autoDispose<List<UiVideo>>(
    (ref) => ref.read(repositoryProvider).history());
final _watchLaterProvider = FutureProvider.autoDispose<List<UiVideo>>(
    (ref) => ref.read(repositoryProvider).watchLater());
final _likedProvider = FutureProvider.autoDispose<List<UiVideo>>(
    (ref) => ref.read(repositoryProvider).liked());
final _playlistsProvider = FutureProvider.autoDispose<List<Playlist>>(
    (ref) => ref.read(repositoryProvider).playlists());

/// Library tab: horizontal shelves of History / Watch later / Liked (each with a
/// "see all" arrow into a full vertical list), plus the user's playlists (tap to
/// open one's contents).
class LibraryScreen extends ConsumerWidget {
  const LibraryScreen({super.key, required this.onOpenVideo});
  final void Function(String videoId) onOpenVideo;

  void _pushList(
      BuildContext context, String title, Future<List<UiVideo>> future) {
    Navigator.of(context).push(MaterialPageRoute(
      builder: (_) => LibraryListScreen(
          title: title, future: future, onOpenVideo: onOpenVideo),
    ));
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final repo = ref.read(repositoryProvider);
    return SafeArea(
      bottom: false,
      child: ListView(
        children: [
          const TabHeader(title: 'Library'),
          _Shelf(
            title: 'History',
            async: ref.watch(_historyProvider),
            onOpenVideo: onOpenVideo,
            onSeeAll: () => Navigator.of(context).push(MaterialPageRoute(
              builder: (_) => HistoryScreen(
                  future: repo.history(), onOpenVideo: onOpenVideo),
            )),
          ),
          _Shelf(
            title: 'Watch later',
            async: ref.watch(_watchLaterProvider),
            onOpenVideo: onOpenVideo,
            onSeeAll: () =>
                _pushList(context, 'Watch later', repo.watchLater()),
          ),
          _Shelf(
            title: 'Liked videos',
            async: ref.watch(_likedProvider),
            onOpenVideo: onOpenVideo,
            onSeeAll: () => _pushList(context, 'Liked videos', repo.liked()),
          ),
          _Playlists(
            async: ref.watch(_playlistsProvider),
            onOpenPlaylist: (p) => _pushList(
                context, p.title, repo.playlistVideos(p.id)),
          ),
          const SizedBox(height: 24),
        ],
      ),
    );
  }
}

/// A tappable section header with a trailing chevron — mirrors YouTube's
/// "History ›" affordance that opens the full list.
class _SectionHeader extends StatelessWidget {
  const _SectionHeader({required this.title, this.onSeeAll});
  final String title;
  final VoidCallback? onSeeAll;

  @override
  Widget build(BuildContext context) {
    final row = Padding(
      padding: const EdgeInsets.fromLTRB(16, 16, 12, 8),
      child: Row(
        children: [
          Text(title,
              style:
                  const TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
          const Spacer(),
          if (onSeeAll != null)
            Icon(LucideIcons.chevronRight,
                color: Theme.of(context).colorScheme.onSurfaceVariant),
        ],
      ),
    );
    if (onSeeAll == null) return row;
    return InkWell(onTap: onSeeAll, child: row);
  }
}

class _Shelf extends StatelessWidget {
  const _Shelf({
    required this.title,
    required this.async,
    required this.onOpenVideo,
    this.onSeeAll,
  });
  final String title;
  final AsyncValue<List<UiVideo>> async;
  final void Function(String) onOpenVideo;
  final VoidCallback? onSeeAll;

  @override
  Widget build(BuildContext context) {
    final videos = async.asData?.value ?? const <UiVideo>[];
    if (async.hasError || (async.hasValue && videos.isEmpty)) {
      return const SizedBox.shrink();
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        _SectionHeader(
            title: title, onSeeAll: videos.isEmpty ? null : onSeeAll),
        SizedBox(
          // 200-wide card = 112.5px thumbnail + 6 gap + two 12px title lines.
          // 150 clipped the title's second line; this fits it with a little slack.
          height: 178,
          child: async.isLoading
              ? const Center(child: CircularProgressIndicator())
              : ListView.separated(
                  scrollDirection: Axis.horizontal,
                  padding: const EdgeInsets.symmetric(horizontal: 12),
                  itemCount: videos.length,
                  separatorBuilder: (_, __) => const SizedBox(width: 10),
                  itemBuilder: (context, i) =>
                      _MiniCard(video: videos[i], onTap: onOpenVideo),
                ),
        ),
      ],
    );
  }
}

class _MiniCard extends StatelessWidget {
  const _MiniCard({required this.video, required this.onTap});
  final UiVideo video;
  final void Function(String) onTap;
  @override
  Widget build(BuildContext context) {
    final badge =
        video.liveNow ? 'LIVE' : Media.durationLabel(video.lengthSeconds);
    return InkWell(
      onTap: () => onTap(video.videoId),
      child: SizedBox(
        width: 200,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            ClipRRect(
              borderRadius: BorderRadius.circular(10),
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
                    if (badge.isNotEmpty)
                      Positioned(
                        right: 6,
                        bottom: 6,
                        child: DurationBadge(text: badge),
                      ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 6),
            Text(video.title.isNotEmpty ? video.title : video.videoId,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(
                    fontSize: 12, fontWeight: FontWeight.w600)),
          ],
        ),
      ),
    );
  }
}

/// Duration / LIVE pill shown bottom-right on a thumbnail. Shared so every
/// library surface renders the badge identically.
class DurationBadge extends StatelessWidget {
  const DurationBadge({super.key, required this.text});
  final String text;
  @override
  Widget build(BuildContext context) => Container(
        decoration: BoxDecoration(
          color: const Color(0xCC000000),
          borderRadius: BorderRadius.circular(4),
        ),
        padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 1),
        child: Text(text,
            style: const TextStyle(color: Colors.white, fontSize: 11)),
      );
}

class _Playlists extends StatelessWidget {
  const _Playlists({required this.async, required this.onOpenPlaylist});
  final AsyncValue<List<Playlist>> async;
  final void Function(Playlist) onOpenPlaylist;
  @override
  Widget build(BuildContext context) {
    final lists = async.asData?.value ?? const <Playlist>[];
    if (lists.isEmpty) return const SizedBox.shrink();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const _SectionHeader(title: 'Playlists'),
        for (final p in lists)
          _PlaylistRow(playlist: p, onTap: () => onOpenPlaylist(p)),
      ],
    );
  }
}

/// A playlist entry with a cover thumbnail + item-count badge (mirrors the Kotlin
/// app / YouTube's "You" page).
class _PlaylistRow extends StatelessWidget {
  const _PlaylistRow({required this.playlist, required this.onTap});
  final Playlist playlist;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final cover = (playlist.coverVideoId?.isNotEmpty ?? false)
        ? Media.thumbFromId(playlist.coverVideoId!)
        : '';
    final muted = Theme.of(context).colorScheme.onSurfaceVariant;
    return InkWell(
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            ClipRRect(
              borderRadius: BorderRadius.circular(12),
              child: SizedBox(
                width: 160,
                child: AspectRatio(
                  aspectRatio: 16 / 9,
                  child: Stack(
                    fit: StackFit.expand,
                    children: [
                      cover.isEmpty
                          ? const ColoredBox(
                              color: Color(0xFF1A1A1A),
                              child: Icon(LucideIcons.listVideo,
                                  color: Color(0xFFAAAAAA), size: 32))
                          : CachedNetworkImage(
                              imageUrl: cover,
                              fit: BoxFit.cover,
                              memCacheWidth: 480,
                              errorWidget: (_, __, ___) => const ColoredBox(
                                  color: Color(0xFF1A1A1A)),
                            ),
                      Positioned(
                        right: 6,
                        bottom: 6,
                        child: Container(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 5, vertical: 2),
                          decoration: BoxDecoration(
                            color: Colors.black.withValues(alpha: 0.8),
                            borderRadius: BorderRadius.circular(4),
                          ),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              const Icon(LucideIcons.listVideo,
                                  color: Colors.white, size: 13),
                              const SizedBox(width: 3),
                              Text('${playlist.itemCount}',
                                  style: const TextStyle(
                                      color: Colors.white, fontSize: 11)),
                            ],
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
                  Text(playlist.title.isNotEmpty
                      ? playlist.title
                      : 'Untitled playlist',
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                          fontSize: 14, fontWeight: FontWeight.w600)),
                  const SizedBox(height: 4),
                  Text('${playlist.itemCount} videos • ${playlist.visibility}',
                      style: TextStyle(fontSize: 12, color: muted)),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
