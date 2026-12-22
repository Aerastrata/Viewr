import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:scroll_animator/scroll_animator.dart';

import '../../data/scroll_tuning.dart';
import '../../data/ui_video.dart';
import 'animated_scroll_speed.dart';
import 'video_card.dart';

/// Scrollable feed of [VideoCard]s with optional infinite scroll. Single column
/// on phones, a responsive grid on wide (web/desktop) layouts. [onLoadMore]
/// fires once when the user nears the end. Ported from the Kotlin `VideoFeed`.
class VideoFeed extends StatefulWidget {
  const VideoFeed({
    super.key,
    required this.videos,
    required this.onOpenVideo,
    this.loadingMore = false,
    this.onLoadMore,
    this.onOpenChannel,
    this.header,
    this.progress = const {},
    this.onSaveLater,
    this.onNotInterested,
    this.onBlockChannel,
  });

  final List<UiVideo> videos;
  final void Function(String videoId) onOpenVideo;
  final bool loadingMore;
  final VoidCallback? onLoadMore;
  final void Function(UiVideo)? onOpenChannel;
  final Widget? header;

  /// videoId → fraction watched (0–1) for the resume bar.
  final Map<String, double> progress;
  final void Function(UiVideo)? onSaveLater;
  final void Function(UiVideo)? onNotInterested;
  final void Function(UiVideo)? onBlockChannel;

  @override
  State<VideoFeed> createState() => _VideoFeedState();
}

class _VideoFeedState extends State<VideoFeed> {
  // On web, a mouse wheel scrolls Flutter in abrupt fixed steps with no
  // momentum. AnimatedScrollController replays Chromium's own scroll curve so
  // the wheel feels like a native web page. Native platforms keep the normal
  // controller (touch/trackpad already have momentum there).
  final ScrollController _controller = kIsWeb
      ? SpeedAnimatedScrollController(
          animationFactory: const ChromiumEaseInOut(),
          speed: webScrollSpeed(),
        )
      : ScrollController();

  @override
  void initState() {
    super.initState();
    _controller.addListener(_onScroll);
  }

  void _onScroll() {
    if (widget.onLoadMore == null) return;
    final pos = _controller.position;
    // Fire when within ~4 cards' worth of the bottom.
    if (pos.pixels >= pos.maxScrollExtent - 1200) widget.onLoadMore!();
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  Widget _card(int i) {
    final video = widget.videos[i];
    return VideoCard(
      video: video,
      onTap: () => widget.onOpenVideo(video.videoId),
      onOpenChannel: widget.onOpenChannel,
      progress: widget.progress[video.videoId],
      onSaveLater: widget.onSaveLater,
      onNotInterested: widget.onNotInterested,
      onBlockChannel: widget.onBlockChannel,
    );
  }

  @override
  Widget build(BuildContext context) {
    final header = widget.header;
    return LayoutBuilder(
      builder: (context, constraints) {
        // Responsive grid on wide layouts (web/desktop), single column on phones.
        // ~340px target per column; the cell ratio is derived from the real cell
        // width so the card (16:9 thumbnail + meta) never overflows.
        final columns = (constraints.maxWidth / 340).floor();
        const pad = 12.0, gap = 16.0, metaH = 92.0;

        Widget grid;
        if (columns >= 2) {
          final cellW =
              (constraints.maxWidth - pad * 2 - gap * (columns - 1)) / columns;
          final cellH = cellW * 9 / 16 + metaH;
          grid = SliverGrid(
            gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
              crossAxisCount: columns,
              crossAxisSpacing: gap,
              mainAxisSpacing: 0,
              childAspectRatio: cellW / cellH,
            ),
            delegate: SliverChildBuilderDelegate(
              (context, i) => _card(i),
              childCount: widget.videos.length,
            ),
          );
        } else {
          grid = SliverList(
            delegate: SliverChildBuilderDelegate(
              (context, i) => _card(i),
              childCount: widget.videos.length,
            ),
          );
        }

        return CustomScrollView(
          controller: _controller,
          slivers: [
            if (header != null) SliverToBoxAdapter(child: header),
            SliverPadding(padding: const EdgeInsets.all(pad), sliver: grid),
            if (widget.loadingMore)
              const SliverToBoxAdapter(
                child: Padding(
                  padding: EdgeInsets.all(16),
                  child: Center(child: CircularProgressIndicator()),
                ),
              ),
          ],
        );
      },
    );
  }
}
