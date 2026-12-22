import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/providers.dart';
import '../../../data/models/library.dart';
import '../../../data/ui_video.dart';
import '../../nav/routes.dart';
import '../../components/states.dart';
import '../../components/video_feed.dart';
import '../explore/explore_screen.dart' show TabHeader;

final _subsProvider = FutureProvider.autoDispose<List<Subscription>>(
    (ref) => ref.read(repositoryProvider).subscriptions());

final _subsFeedProvider = FutureProvider.autoDispose<List<UiVideo>>(
    (ref) => ref.read(repositoryProvider).subscriptionsFeed());

/// Creators tab: a strip of subscribed channels over their latest uploads.
class SubscriptionsScreen extends ConsumerWidget {
  const SubscriptionsScreen({super.key, required this.onOpenVideo});
  final void Function(String videoId) onOpenVideo;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final subs = ref.watch(_subsProvider);
    final feed = ref.watch(_subsFeedProvider);
    // Some subscriptions have no stored avatar; borrow one from the feed's cards
    // (keyed by channel id) so the rail fills in without a channel round-trip.
    final avatarByChannel = <String, String>{};
    for (final v in feed.asData?.value ?? const <UiVideo>[]) {
      if (v.authorId.isNotEmpty && v.avatarUrl.isNotEmpty) {
        avatarByChannel.putIfAbsent(v.authorId, () => v.avatarUrl);
      }
    }
    void openChannel(String id) => context.push(Routes.channel(id));
    return SafeArea(
      bottom: false,
      child: Column(
        children: [
          const TabHeader(title: 'Creators'),
          subs.maybeWhen(
            data: (list) => list.isEmpty
                ? const SizedBox.shrink()
                : SizedBox(
                    height: 96,
                    child: ListView.separated(
                      scrollDirection: Axis.horizontal,
                      padding: const EdgeInsets.symmetric(horizontal: 12),
                      itemCount: list.length,
                      separatorBuilder: (_, __) => const SizedBox(width: 14),
                      itemBuilder: (context, i) => _ChannelChip(
                        sub: list[i],
                        fallbackAvatar: avatarByChannel[list[i].channelId],
                        onTap: () => openChannel(list[i].channelId),
                      ),
                    ),
                  ),
            orElse: () => const SizedBox.shrink(),
          ),
          Expanded(
            child: feed.when(
              loading: () => const LoadingBox(),
              error: (e, _) => ErrorBox(
                message: e.toString().replaceFirst('Exception: ', ''),
                onRetry: () => ref.invalidate(_subsFeedProvider),
              ),
              data: (videos) => videos.isEmpty
                  ? const EmptyBox(
                      message: 'No recent uploads from your subscriptions.')
                  : VideoFeed(
                      videos: videos,
                      onOpenVideo: onOpenVideo,
                      onOpenChannel: (v) => openChannel(v.authorId),
                    ),
            ),
          ),
        ],
      ),
    );
  }
}

class _ChannelChip extends StatelessWidget {
  const _ChannelChip(
      {required this.sub, required this.onTap, this.fallbackAvatar});
  final Subscription sub;
  final VoidCallback onTap;
  final String? fallbackAvatar;
  @override
  Widget build(BuildContext context) {
    final name = sub.author ?? '';
    final initial = name.trim().isEmpty ? '•' : name.trim()[0].toUpperCase();
    // Stored avatar (raw URL → proxy) if present, else a feed-borrowed one
    // (already proxied), else initials.
    final avatar = (sub.avatar?.isNotEmpty ?? false)
        ? Media.imageProxy(sub.avatar)
        : (fallbackAvatar ?? '');
    return GestureDetector(
      onTap: onTap,
      child: SizedBox(
      width: 72,
      child: Column(
        children: [
          ClipOval(
            child: Container(
              width: 56,
              height: 56,
              color: const Color(0xFF272727),
              alignment: Alignment.center,
              child: avatar.isEmpty
                  ? Text(initial,
                      style: const TextStyle(color: Color(0xFFF1F1F1)))
                  : CachedNetworkImage(
                      imageUrl: avatar,
                      width: 56,
                      height: 56,
                      fit: BoxFit.cover,
                      memCacheWidth: 128,
                      errorWidget: (_, __, ___) => Text(initial,
                          style: const TextStyle(color: Color(0xFFF1F1F1))),
                    ),
            ),
          ),
          const SizedBox(height: 4),
          Text(name,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              textAlign: TextAlign.center,
              style: const TextStyle(fontSize: 11, color: Color(0xFFAAAAAA))),
        ],
      ),
    ),
    );
  }
}
