import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers.dart';
import '../../../data/ui_video.dart';
import '../../components/states.dart';
import '../../components/video_feed.dart';

// (display label, backend key). The keys must match the server's EXPLORE_QUERIES
// (lowercase; note "Sports" → "sport") — otherwise every category returns empty.
const _categories = <(String, String)>[
  ('Trending', 'trending'),
  ('Music', 'music'),
  ('Gaming', 'gaming'),
  ('Movies', 'movies'),
  ('News', 'news'),
  ('Sports', 'sport'),
  ('Tech', 'tech'),
  ('Learning', 'learning'),
];

final _exploreProvider =
    FutureProvider.autoDispose.family<List<UiVideo>, String>((ref, category) async {
  final (videos, _) = await ref.read(repositoryProvider).exploreFeed(category);
  return videos;
});

/// Explore / trending tab: category chips over a video feed.
class ExploreScreen extends ConsumerStatefulWidget {
  const ExploreScreen({super.key, required this.onOpenVideo, this.onOpenChannel});
  final void Function(String videoId) onOpenVideo;
  final void Function(UiVideo)? onOpenChannel;

  @override
  ConsumerState<ExploreScreen> createState() => _ExploreScreenState();
}

class _ExploreScreenState extends ConsumerState<ExploreScreen> {
  String _category = _categories.first.$2;

  @override
  Widget build(BuildContext context) {
    final async = ref.watch(_exploreProvider(_category));
    return SafeArea(
      bottom: false,
      child: Column(
        children: [
          const _Header(title: 'Explore'),
          SizedBox(
            height: 56,
            child: ListView.separated(
              scrollDirection: Axis.horizontal,
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
              itemCount: _categories.length,
              separatorBuilder: (_, __) => const SizedBox(width: 8),
              itemBuilder: (context, i) {
                final (label, key) = _categories[i];
                return _Chip(
                  label: label,
                  active: key == _category,
                  onTap: () => setState(() => _category = key),
                );
              },
            ),
          ),
          Expanded(
            child: async.when(
              loading: () => const LoadingBox(),
              error: (e, _) => ErrorBox(
                message: e.toString().replaceFirst('Exception: ', ''),
                onRetry: () => ref.invalidate(_exploreProvider(_category)),
              ),
              data: (videos) => videos.isEmpty
                  ? const EmptyBox(message: 'Nothing here right now.')
                  : VideoFeed(
                      videos: videos,
                      onOpenVideo: widget.onOpenVideo,
                      onOpenChannel: widget.onOpenChannel,
                    ),
            ),
          ),
        ],
      ),
    );
  }
}

class _Header extends StatelessWidget {
  const _Header({required this.title});
  final String title;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
        child: Align(
          alignment: Alignment.centerLeft,
          child: Text(title,
              style:
                  const TextStyle(fontSize: 22, fontWeight: FontWeight.bold)),
        ),
      );
}

class _Chip extends StatelessWidget {
  const _Chip({required this.label, required this.active, required this.onTap});
  final String label;
  final bool active;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(8),
      child: Container(
        alignment: Alignment.center,
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
        decoration: BoxDecoration(
          color: active ? const Color(0xFFF1F1F1) : const Color(0xFF272727),
          borderRadius: BorderRadius.circular(8),
        ),
        child: Text(label,
            // Include descenders (g/y/p tails) in the line box so they aren't clipped.
            strutStyle: const StrutStyle(fontSize: 13, height: 1.3, forceStrutHeight: true),
            style: TextStyle(
                color: active ? const Color(0xFF0F0F0F) : const Color(0xFFF1F1F1),
                fontWeight: FontWeight.w600,
                fontSize: 13)),
      ),
    );
  }
}

/// Shared simple header used by the secondary tabs.
class TabHeader extends StatelessWidget {
  const TabHeader({super.key, required this.title});
  final String title;
  @override
  Widget build(BuildContext context) => _Header(title: title);
}
