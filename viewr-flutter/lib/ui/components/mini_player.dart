import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../core/providers.dart';
import '../../playback/playback_controller.dart';

/// Docked mini player shown above the bottom nav when a video is minimized.
/// Tapping it re-expands the full watch screen. Ported from the Kotlin
/// `MiniPlayer`.
class MiniPlayer extends ConsumerWidget {
  const MiniPlayer({super.key, required this.onExpand});
  final void Function(String videoId) onExpand;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final playback = ref.watch(playbackControllerProvider);
    return ValueListenableBuilder<PlayerMode>(
      valueListenable: playback.mode,
      builder: (context, mode, _) {
        if (mode != PlayerMode.mini) return const SizedBox.shrink();
        return ValueListenableBuilder<NowPlaying?>(
          valueListenable: playback.current,
          builder: (context, current, _) {
            if (current == null) return const SizedBox.shrink();
            return _Bar(
              playback: playback,
              current: current,
              onExpand: () => onExpand(current.videoId),
            );
          },
        );
      },
    );
  }
}

class _Bar extends StatelessWidget {
  const _Bar({
    required this.playback,
    required this.current,
    required this.onExpand,
  });

  final PlaybackController playback;
  final NowPlaying current;
  final VoidCallback onExpand;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Material(
      color: const Color(0xFF181818),
      child: InkWell(
        onTap: onExpand,
        child: SizedBox(
          height: 60,
          child: Row(
            children: [
              ClipRRect(
                borderRadius: BorderRadius.circular(8),
                child: SizedBox(
                  width: 100,
                  height: 56,
                  // The live playback surface — the same shared engine, now
                  // rendering here while minimized (not a static thumbnail).
                  child: playback.backend.buildVideo(fit: BoxFit.cover),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(current.title,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                            fontSize: 13, fontWeight: FontWeight.w600)),
                    Text(current.author,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                            fontSize: 12, color: scheme.onSurfaceVariant)),
                  ],
                ),
              ),
              StreamBuilder<bool>(
                stream: playback.backend.playingStream,
                initialData: playback.backend.isPlaying,
                builder: (context, snap) => IconButton(
                  icon: Icon(
                      (snap.data ?? false) ? LucideIcons.pause : LucideIcons.play),
                  onPressed: playback.togglePlayPause,
                ),
              ),
              IconButton(
                icon: const Icon(LucideIcons.x),
                onPressed: playback.close,
              ),
            ],
          ),
        ),
      ),
    );
  }
}
