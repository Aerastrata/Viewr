import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../core/theme.dart';
import '../../data/ui_video.dart';

/// Single-column feed card. Ported from the Kotlin `VideoCard` composable.
class VideoCard extends StatefulWidget {
  const VideoCard({
    super.key,
    required this.video,
    required this.onTap,
    this.onOpenChannel,
    this.progress,
    this.onSaveLater,
    this.onNotInterested,
    this.onBlockChannel,
  });

  final UiVideo video;
  final VoidCallback onTap;
  final void Function(UiVideo)? onOpenChannel;

  /// Fraction watched (0–1); draws a resume bar on the thumbnail when set.
  final double? progress;
  final void Function(UiVideo)? onSaveLater;
  final void Function(UiVideo)? onNotInterested;
  final void Function(UiVideo)? onBlockChannel;

  @override
  State<VideoCard> createState() => _VideoCardState();
}

class _VideoCardState extends State<VideoCard> {
  bool _hovered = false;

  bool get _hasMenu =>
      widget.onSaveLater != null ||
      widget.onNotInterested != null ||
      widget.onBlockChannel != null;

  @override
  Widget build(BuildContext context) {
    final video = widget.video;
    final muted = Theme.of(context).colorScheme.onSurfaceVariant;
    final sub = [video.author, video.meta].where((s) => s.isNotEmpty).join(' • ');
    final channelTap =
        (widget.onOpenChannel != null && video.authorId.isNotEmpty)
            ? widget.onOpenChannel
            : null;

    // Match the React web: hovering zooms the thumbnail (group-hover:scale-105)
    // rather than painting a highlight over the card.
    return MouseRegion(
      onEnter: (_) => setState(() => _hovered = true),
      onExit: (_) => setState(() => _hovered = false),
      child: InkWell(
        onTap: widget.onTap,
        hoverColor: Colors.transparent,
        child: Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              _Thumbnail(video: video, progress: widget.progress, hovered: _hovered),
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  GestureDetector(
                    onTap: channelTap == null ? null : () => channelTap(video),
                    child: ChannelAvatar(video: video, size: 36),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          video.title.isNotEmpty ? video.title : video.videoId,
                          style: const TextStyle(
                              fontSize: 14, fontWeight: FontWeight.w600),
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                        ),
                        if (sub.isNotEmpty)
                          Padding(
                            padding: const EdgeInsets.only(top: 2),
                            child: GestureDetector(
                              onTap: channelTap == null
                                  ? null
                                  : () => channelTap(video),
                              child: Text(sub,
                                  style: TextStyle(fontSize: 12, color: muted),
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis),
                            ),
                          ),
                      ],
                    ),
                  ),
                  if (_hasMenu)
                    // Top-aligned with the title's first line, coloured like the
                    // title (not muted) — matches YouTube/React.
                    SizedBox(
                      width: 28,
                      height: 20,
                      child: IconButton(
                        padding: EdgeInsets.zero,
                        alignment: Alignment.topCenter,
                        iconSize: 18,
                        color: Theme.of(context).colorScheme.onSurface,
                        icon: const Icon(LucideIcons.ellipsisVertical),
                        onPressed: () => _openMenu(context),
                      ),
                    ),
                ],
              ),
            ),
          ],
        ),
        ),
      ),
    );
  }

  Future<void> _openMenu(BuildContext context) async {
    final scheme = Theme.of(context).colorScheme;
    await showModalBottomSheet<void>(
      context: context,
      backgroundColor: scheme.surface,
      shape: const RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(top: Radius.circular(20))),
      builder: (sheetContext) {
        Widget tile(IconData icon, String label, void Function(UiVideo)? cb) {
          if (cb == null) return const SizedBox.shrink();
          return ListTile(
            leading: Icon(icon),
            title: Text(label),
            onTap: () {
              Navigator.pop(sheetContext);
              cb(widget.video);
            },
          );
        }

        return SafeArea(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              tile(LucideIcons.clock, 'Save to Watch Later', widget.onSaveLater),
              tile(LucideIcons.ban, 'Not interested', widget.onNotInterested),
              tile(LucideIcons.userMinus, "Don't recommend channel",
                  widget.onBlockChannel),
            ],
          ),
        );
      },
    );
  }
}

class _Thumbnail extends StatelessWidget {
  const _Thumbnail({required this.video, this.progress, this.hovered = false});
  final UiVideo video;
  final double? progress;
  final bool hovered;

  @override
  Widget build(BuildContext context) {
    final badge =
        video.liveNow ? 'LIVE' : Media.durationLabel(video.lengthSeconds);
    return ClipRRect(
      borderRadius: BorderRadius.circular(16),
      child: AspectRatio(
        aspectRatio: 16 / 9,
        child: Stack(
          fit: StackFit.expand,
          children: [
            Container(color: const Color(0xFF1A1A1A)),
            if (video.thumbnailUrl.isNotEmpty)
              // Zoom the thumbnail on hover (YouTube/React `group-hover:scale-105`).
              // The parent ClipRRect crops the overflow so only the image grows.
              AnimatedScale(
                scale: hovered ? 1.05 : 1.0,
                duration: const Duration(milliseconds: 200),
                curve: Curves.easeOut,
                child: CachedNetworkImage(
                  imageUrl: video.thumbnailUrl,
                  fit: BoxFit.cover,
                  // Decode thumbnails downscaled — grid cards are small, so
                  // decoding the source maxres per card is what janks web scroll.
                  memCacheWidth: 720,
                  fadeInDuration: const Duration(milliseconds: 120),
                  errorWidget: (_, _, _) => const SizedBox.shrink(),
                ),
              ),
            if (badge.isNotEmpty)
              Positioned(
                right: 6,
                bottom: 6,
                child: Container(
                  decoration: BoxDecoration(
                    color: const Color(0xCC000000),
                    borderRadius: BorderRadius.circular(4),
                  ),
                  padding:
                      const EdgeInsets.symmetric(horizontal: 4, vertical: 1),
                  child: Text(badge,
                      style: const TextStyle(
                          color: Colors.white, fontSize: 11)),
                ),
              ),
            // Resume bar (YouTube-style) for videos already partly watched.
            if (progress != null && progress! > 0)
              Positioned(
                left: 0,
                right: 0,
                bottom: 0,
                child: Container(
                  height: 3,
                  color: Colors.white24,
                  child: FractionallySizedBox(
                    alignment: Alignment.centerLeft,
                    widthFactor: progress!.clamp(0.0, 1.0),
                    child: Container(color: ViewrColors.accent),
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

/// Channel avatar that always renders a circle: the proxied image, else the
/// author's initial. Mirrors the Kotlin initials fallback.
class ChannelAvatar extends StatelessWidget {
  const ChannelAvatar({super.key, required this.video, this.size = 36});
  final UiVideo video;
  final double size;

  @override
  Widget build(BuildContext context) {
    final initial = video.author.trim().isEmpty
        ? '•'
        : video.author.trim()[0].toUpperCase();
    return ClipOval(
      child: Container(
        width: size,
        height: size,
        color: const Color(0xFF272727),
        alignment: Alignment.center,
        child: video.avatarUrl.isNotEmpty
            ? CachedNetworkImage(
                imageUrl: video.avatarUrl,
                width: size,
                height: size,
                fit: BoxFit.cover,
                // Avatars are tiny — decode at ~display size, not full source.
                memCacheWidth: 128,
                errorWidget: (_, _, _) => Text(initial,
                    style: const TextStyle(
                        color: Color(0xFFF1F1F1),
                        fontWeight: FontWeight.w600)),
              )
            : Text(initial,
                style: const TextStyle(
                    color: Color(0xFFF1F1F1), fontWeight: FontWeight.w600)),
      ),
    );
  }
}

/// Compact horizontal row variant used in watch "up next" and library lists.
class VideoRow extends StatelessWidget {
  const VideoRow({
    super.key,
    required this.video,
    required this.onTap,
    this.onSaveLater,
    this.onNotInterested,
    this.onBlockChannel,
  });
  final UiVideo video;
  final VoidCallback onTap;
  final void Function(UiVideo)? onSaveLater;
  final void Function(UiVideo)? onNotInterested;
  final void Function(UiVideo)? onBlockChannel;

  bool get _hasMenu =>
      onSaveLater != null || onNotInterested != null || onBlockChannel != null;

  @override
  Widget build(BuildContext context) {
    final muted = Theme.of(context).colorScheme.onSurfaceVariant;
    final sub = [video.author, video.meta].where((s) => s.isNotEmpty).join(' • ');
    final badge =
        video.liveNow ? 'LIVE' : Media.durationLabel(video.lengthSeconds);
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
                height: 90,
                child: Stack(
                  fit: StackFit.expand,
                  children: [
                    Container(color: const Color(0xFF1A1A1A)),
                    if (video.thumbnailUrl.isNotEmpty)
                      CachedNetworkImage(
                          imageUrl: video.thumbnailUrl,
                          fit: BoxFit.cover,
                          // Row thumb is ~160px wide; don't decode full maxres.
                          memCacheWidth: 480),
                    if (badge.isNotEmpty)
                      Positioned(
                        right: 4,
                        bottom: 4,
                        child: Container(
                          decoration: BoxDecoration(
                            color: const Color(0xCC000000),
                            borderRadius: BorderRadius.circular(4),
                          ),
                          padding: const EdgeInsets.symmetric(
                              horizontal: 4, vertical: 1),
                          child: Text(badge,
                              style: const TextStyle(
                                  color: Colors.white, fontSize: 11)),
                        ),
                      ),
                  ],
                ),
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(video.title.isNotEmpty ? video.title : video.videoId,
                      style: const TextStyle(
                          fontSize: 14, fontWeight: FontWeight.w600),
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis),
                  if (sub.isNotEmpty)
                    Padding(
                      padding: const EdgeInsets.only(top: 4),
                      child: Text(sub,
                          style: TextStyle(fontSize: 12, color: muted),
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis),
                    ),
                ],
              ),
            ),
            if (_hasMenu) _rowMenu(context),
          ],
        ),
      ),
    );
  }

  Widget _rowMenu(BuildContext context) => PopupMenuButton<String>(
        padding: EdgeInsets.zero,
        iconSize: 18,
        color: const Color(0xFF272727),
        icon: Icon(LucideIcons.ellipsisVertical,
            color: Theme.of(context).colorScheme.onSurface),
        onSelected: (v) {
          if (v == 'save') onSaveLater?.call(video);
          if (v == 'notint') onNotInterested?.call(video);
          if (v == 'block') onBlockChannel?.call(video);
        },
        itemBuilder: (_) => [
          if (onSaveLater != null)
            const PopupMenuItem(
              value: 'save',
              child: Row(children: [
                Icon(LucideIcons.clock, size: 18),
                SizedBox(width: 10),
                Text('Save to Watch Later'),
              ]),
            ),
          if (onNotInterested != null)
            const PopupMenuItem(
              value: 'notint',
              child: Row(children: [
                Icon(LucideIcons.ban, size: 18),
                SizedBox(width: 10),
                Text('Not interested'),
              ]),
            ),
          if (onBlockChannel != null)
            const PopupMenuItem(
              value: 'block',
              child: Row(children: [
                Icon(LucideIcons.userMinus, size: 18),
                SizedBox(width: 10),
                Text("Don't recommend channel"),
              ]),
            ),
        ],
      );
}
