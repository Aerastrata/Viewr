import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../data/ui_video.dart';
import '../../components/states.dart';
import '../../components/video_feed.dart';
import '../../components/viewr_header.dart';
import 'home_notifier.dart';

class HomeScreen extends ConsumerWidget {
  const HomeScreen({
    super.key,
    required this.onOpenVideo,
    this.onOpenChannel,
    this.onOpenSearch,
    this.onOpenAccount,
    this.onOpenNotifications,
  });

  final void Function(String videoId) onOpenVideo;
  final void Function(UiVideo)? onOpenChannel;
  final VoidCallback? onOpenSearch;
  final VoidCallback? onOpenAccount;
  final VoidCallback? onOpenNotifications;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final state = ref.watch(homeNotifierProvider);
    final vm = ref.read(homeNotifierProvider.notifier);

    return Column(
      children: [
        ViewrHeader(
          onSearch: onOpenSearch,
          onNotifications: onOpenNotifications,
          onAvatar: onOpenAccount,
        ),
        _ChipBar(
          chips: state.chips,
          selected: state.selectedChip,
          onSelect: vm.selectChip,
          onRefresh: vm.refresh,
        ),
        Expanded(child: _body(state, vm)),
      ],
    );
  }

  Widget _body(HomeState state, HomeNotifier vm) {
    return switch (state.feed) {
      Loading() => const LoadingBox(),
      Failure(message: final m) => ErrorBox(message: m, onRetry: vm.refresh),
      Success(data: final videos) => videos.isEmpty
          ? const EmptyBox(
              message:
                  'No recommendations yet. Watch a few videos to train your feed.')
          : RefreshIndicator(
              onRefresh: vm.refresh,
              child: VideoFeed(
                videos: videos,
                onOpenVideo: onOpenVideo,
                onOpenChannel: onOpenChannel,
                loadingMore: state.loadingMore,
                onLoadMore: vm.loadMore,
                progress: state.progress,
                onSaveLater: vm.saveLater,
                onNotInterested: vm.notInterested,
                onBlockChannel: vm.blockChannel,
              ),
            ),
    };
  }
}

class _ChipBar extends StatelessWidget {
  const _ChipBar({
    required this.chips,
    required this.selected,
    required this.onSelect,
    required this.onRefresh,
  });

  final List<String> chips;
  final String selected;
  final void Function(String) onSelect;
  final VoidCallback onRefresh;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: 60,
      child: ListView(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
        children: [
          for (final chip in chips) ...[
            _Chip(
              label: chip,
              active: chip == selected,
              onTap: () => onSelect(chip),
            ),
            const SizedBox(width: 8),
          ],
          InkWell(
            onTap: onRefresh,
            borderRadius: BorderRadius.circular(20),
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
              decoration: BoxDecoration(
                border: Border.all(color: const Color(0xFF3F3F3F)),
                borderRadius: BorderRadius.circular(20),
              ),
              child: const Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(LucideIcons.refreshCw, size: 16, color: Color(0xFFF1F1F1)),
                  SizedBox(width: 6),
                  Text('Refresh',
                      style: TextStyle(
                          color: Color(0xFFF1F1F1),
                          fontWeight: FontWeight.w600,
                          fontSize: 13)),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _Chip extends StatelessWidget {
  const _Chip(
      {required this.label, required this.active, required this.onTap});
  final String label;
  final bool active;
  final VoidCallback onTap;

  /// Chip labels arrive lowercase from the server; render them Title Case to
  /// match the React web pills ("Comedy", "Gaming").
  static String _titleCase(String s) => s
      .split(' ')
      .where((w) => w.isNotEmpty)
      .map((w) => w[0].toUpperCase() + w.substring(1))
      .join(' ');

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(8),
      child: Container(
        alignment: Alignment.center,
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 9),
        decoration: BoxDecoration(
          color: active ? const Color(0xFFF1F1F1) : const Color(0xFF272727),
          borderRadius: BorderRadius.circular(8),
        ),
        child: Text(_titleCase(label),
            style: TextStyle(
                color:
                    active ? const Color(0xFF0F0F0F) : const Color(0xFFF1F1F1),
                fontWeight: FontWeight.w600,
                fontSize: 14)),
      ),
    );
  }
}
