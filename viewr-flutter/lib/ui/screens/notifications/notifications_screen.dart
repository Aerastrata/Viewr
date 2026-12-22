import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers.dart';
import '../../../data/ui_video.dart';
import '../../components/states.dart';
import '../../components/video_feed.dart';

final _notificationsProvider = FutureProvider.autoDispose<List<UiVideo>>(
  (ref) async {
    final (videos, _) = await ref.read(repositoryProvider).notifications();
    // Best-effort: clear the unseen badge once viewed.
    ref.read(repositoryProvider).markNotificationsSeen();
    return videos;
  },
);

/// Notifications: latest uploads from subscribed channels.
class NotificationsScreen extends ConsumerWidget {
  const NotificationsScreen({super.key, required this.onOpenVideo});
  final void Function(String videoId) onOpenVideo;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final async = ref.watch(_notificationsProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('Notifications')),
      body: async.when(
        loading: () => const LoadingBox(),
        error: (e, _) => ErrorBox(
          message: e.toString().replaceFirst('Exception: ', ''),
          onRetry: () => ref.invalidate(_notificationsProvider),
        ),
        data: (videos) => videos.isEmpty
            ? const EmptyBox(message: 'Nothing new from your subscriptions.')
            : VideoFeed(videos: videos, onOpenVideo: onOpenVideo),
      ),
    );
  }
}
