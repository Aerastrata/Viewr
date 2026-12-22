import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:video_player/video_player.dart';
import 'package:visibility_detector/visibility_detector.dart';

import '../../../core/providers.dart';
import '../../../core/theme.dart';
import '../../../data/models/library.dart';
import '../../../data/models/video.dart';
import '../../../data/session.dart';
import '../../../data/ui_video.dart';
import '../../components/like_button.dart';
import '../../components/states.dart';

/// Clips: a full-screen vertical Shorts player.
///
/// One reused ExoPlayer (better_player) plays the current clip, re-pointed on
/// each swipe via `setupDataSource`. This is deliberately *not* a controller pool:
/// the media flows through the piped-proxy, which chokes on concurrent streams
/// (the earlier "stops"), so a single stream is the robust choice. Snappiness
/// instead comes from a low `bufferForPlaybackMs` (~300ms) so ExoPlayer begins
/// playback almost immediately rather than waiting on its default ~2.5s buffer.
/// `fit: cover` crop-fills the 1080×1920 source to the screen.
class ClipsScreen extends ConsumerStatefulWidget {
  const ClipsScreen({
    super.key,
    required this.onOpenVideo,
    this.onOpenSearch,
    this.onOpenChannel,
  });
  final void Function(String videoId) onOpenVideo;
  final VoidCallback? onOpenSearch;
  final void Function(String channelId)? onOpenChannel;

  @override
  ConsumerState<ClipsScreen> createState() => _ClipsScreenState();
}

class _ClipsScreenState extends ConsumerState<ClipsScreen>
    with WidgetsBindingObserver, SingleTickerProviderStateMixin {
  final _pageController = PageController();

  // Centre pause/play flash (like the Kotlin overlay): shows the icon of the
  // state you just entered, fading out.
  late final AnimationController _flash =
      AnimationController(vsync: this, duration: const Duration(milliseconds: 600));
  IconData _flashIcon = LucideIcons.pause;

  /// Controllers for the visible window {index, index+1}. The next clip is
  /// pre-initialized and buffered while the current one plays, so a forward swipe
  /// lands on an already-ready video. One-ahead only, to keep concurrent pulls
  /// through the piped-proxy low (more than that trips its stream timeouts).
  final Map<int, VideoPlayerController> _pool = {};
  final Map<int, int> _retries = {};
  static const _maxRetries = 2;
  bool _inWindow(int i) => i == _index || i == _index + 1;
  VideoPlayerController? get _current => _pool[_index];

  List<UiVideo> _clips = const [];
  int _index = 0;
  bool _loading = true;
  double _volume = 100; // 0..100, applied to every pooled controller
  bool _paused = false;
  bool _visible = true;
  bool _foreground = true;
  String? _error;

  /// Dedup signals (backend upserts anyway): [_seen] fires on scroll-past/dwell;
  /// [_watched] fires at 70% and feeds history/taste.
  final Set<String> _seen = {};
  final Set<String> _watched = {};

  // Live state for the current clip. Detail (like count / description / avatar),
  // comment count and subscribe state are cached per videoId and *prefetched for
  // the next clip*, so the rail shows real counts the instant you land on a clip
  // instead of populating a second later.
  VideoDetail? _detail;
  int? _commentCount;
  bool _subscribed = false;
  final Map<String, VideoDetail> _detailCache = {};
  final Map<String, int> _commentCache = {};
  final Map<String, bool> _subCache = {};
  final Set<String> _detailFetched = {}; // fetched-or-in-flight ids
  final Set<String> _likedIds = {};
  final Set<String> _dislikedIds = {};

  // Infinite scroll: append fresh (server-deduped) shorts as you near the end.
  bool _loadingMore = false;
  bool _hasMore = true;
  bool _firstOpen = true;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _load();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    _foreground = state == AppLifecycleState.resumed;
    _applyPlayState();
  }

  Future<void> _load() async {
    try {
      final clips = await ref.read(repositoryProvider).shorts(limit: 20);
      if (!mounted) return;
      setState(() {
        _clips = clips;
        _loading = false;
      });
      if (clips.isNotEmpty) {
        // Warm the extraction for the opening clips so the first swipes are fast.
        ref
            .read(repositoryProvider)
            .prewarm(clips.take(4).map((c) => c.videoId), max: 3);
        _onPageChanged(0);
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = e.toString().replaceFirst('Exception: ', '');
          _loading = false;
        });
      }
    }
  }

  Future<VideoPlayerController?> _ensure(int i) async {
    if (i < 0 || i >= _clips.length) return null;
    final existing = _pool[i];
    if (existing != null) return existing;
    final clip = _clips[i];
    final token = session.token;
    final controller = VideoPlayerController.networkUrl(
      // Portrait short → "height" is the long side. 1280 = a crisp 720×1280
      // portrait at ~half the bandwidth of 1080×1920, so it starts fast and
      // doesn't stall the fragile piped-proxy while the next clip preloads.
      Uri.parse(Media.absolute('/api/dash/${clip.videoId}?height=1280')),
      formatHint: VideoFormat.dash,
      httpHeaders: {
        if (token != null && token.isNotEmpty) 'Authorization': 'Bearer $token',
      },
    );
    _pool[i] = controller;
    try {
      await controller.initialize();
    } catch (e) {
      debugPrint('short init error ($i): $e');
    }
    if (!mounted || !_inWindow(i) || _pool[i] != controller) {
      if (_pool[i] == controller) {
        _pool.remove(i);
        controller.dispose();
      }
      return null;
    }
    controller
      ..setLooping(true)
      ..setVolume(_volume / 100)
      ..addListener(() => _onControllerUpdate(i, controller));
    return controller;
  }

  void _onControllerUpdate(int i, VideoPlayerController controller) {
    if (!mounted || _pool[i] != controller) return;
    final value = controller.value;
    // 70% watched → history/taste.
    if (i == _index && value.isInitialized && !value.hasError) {
      final total = value.duration.inMilliseconds;
      if (total > 0 && value.position.inMilliseconds / total >= 0.7) {
        final clip = _clips[i];
        if (_watched.add(clip.videoId) &&
            ref
                .read(settingsProvider.notifier)
                .boolOr('storeWatchHistory', true)) {
          ref
              .read(repositoryProvider)
              .recordWatch(clip.videoId, clip.title, clip.author, isShort: true);
        }
      }
    }
    if (!value.hasError) return;
    final attempts = _retries[i] ?? 0;
    if (attempts >= _maxRetries) return;
    _retries[i] = attempts + 1;
    _pool.remove(i);
    controller.dispose();
    if (!_inWindow(i)) return;
    _ensure(i).then((c) {
      if (!mounted || _index != i || c == null) return;
      _applyPlayState();
      setState(() {});
    });
  }

  void _applyPlayState() {
    final c = _current;
    if (c == null) return;
    if (_visible && _foreground && !_paused) {
      c.play();
    } else {
      c.pause();
    }
  }

  Future<void> _onPageChanged(int i) async {
    final prev = _index;
    setState(() {
      _index = i;
      _paused = false;
      // Apply cached detail immediately (prefetched while the previous clip
      // played) so counts are present on arrival, not a beat later.
      final id = _clips[i].videoId;
      _detail = _detailCache[id];
      _commentCount = _commentCache[id];
      _subscribed = _subCache[id] ?? false;
    });
    if (prev != i) _markSeen(prev);
    if (i >= _clips.length - 3) _loadMore();
    // Drop anything outside {i, i+1}; pause the rest.
    for (final key in _pool.keys.toList()) {
      if (!_inWindow(key)) {
        _pool.remove(key)?.dispose();
        _retries.remove(key);
      }
    }
    for (final entry in _pool.entries) {
      if (entry.key != i) entry.value.pause();
    }
    if (mounted) setState(() {});

    final cur = await _ensure(i);
    if (!mounted || _index != i) return;
    if (cur != null) _applyPlayState();
    if (mounted) setState(() {});
    // The video's real dimensions can land a frame after it starts drawing, so
    // the very first paint may crop-fill against a not-yet-settled size (a brief
    // wrong-ratio flash). Force a rebuild next frame so it's correct on open.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted && _index == i) setState(() {});
    });
    // On the very first cold open (fresh install), the video texture initializes
    // slowly and the first frame can paint before its size settles — the
    // "jiggle to fix it" glitch. A couple of one-time delayed rebuilds settle it.
    if (_firstOpen) {
      _firstOpen = false;
      for (final ms in const [250, 650, 1200]) {
        Future.delayed(Duration(milliseconds: ms), () {
          if (mounted) setState(() {});
        });
      }
    }
    _armSeen(i);
    // Piped's stream extraction (`getVideo`, ~2–3s cold, cached ~10min) gates the
    // manifest, the counts detail, AND warm() — they all share it. Resolve it for
    // the current clip and a few ahead so swipes and counts are instant on
    // arrival instead of paying the cold extraction each time. It's the same
    // total Piped work, just moved earlier; staggered + guarded so a fast swipe
    // cancels pending warms.
    _fetchDetail(_clips[i].videoId);
    if (i + 1 < _clips.length) {
      Future.delayed(const Duration(milliseconds: 250), () {
        if (mounted && _index == i) _fetchDetail(_clips[i + 1].videoId);
      });
    }
    // Pre-resolve the stream extraction for the clips after next (deduped by the
    // repo), so by the time you swipe there the manifest is already cached.
    final upcoming = [
      for (var k = 2; k <= 5 && i + k < _clips.length; k++) _clips[i + k].videoId
    ];
    if (upcoming.isNotEmpty) {
      ref.read(repositoryProvider).prewarm(upcoming, max: 3);
    }

    // Preload the next clip's controller so the forward swipe is instant.
    await _ensure(i + 1);
    if (mounted && _index == i) setState(() {});
  }

  /// Fetch (once) and cache a clip's detail + comment/subscribe state, applying
  /// it live if that clip is the one on screen.
  Future<void> _fetchDetail(String id) async {
    if (_detailFetched.contains(id)) return;
    _detailFetched.add(id);
    final repo = ref.read(repositoryProvider);
    final detail =
        await repo.video(id).then<VideoDetail?>((d) => d, onError: (_) => null);
    if (detail != null) {
      _detailCache[id] = detail;
      if (detail.authorId.isNotEmpty) {
        repo.isSubscribed(detail.authorId).then((v) {
          _subCache[id] = v;
          _applyIfCurrent(id);
        });
      }
    }
    repo.commentCount(id).then((c) {
      if (c != null) _commentCache[id] = c;
      _applyIfCurrent(id);
    });
    _applyIfCurrent(id);
  }

  void _applyIfCurrent(String id) {
    if (!mounted || _clips.isEmpty || _clips[_index].videoId != id) return;
    setState(() {
      _detail = _detailCache[id];
      _commentCount = _commentCache[id];
      _subscribed = _subCache[id] ?? false;
    });
  }

  int _emptyLoadMores = 0;

  List<UiVideo> _onlyNew(List<UiVideo> more) {
    final existing = _clips.map((c) => c.videoId).toSet();
    return more.where((c) => !existing.contains(c.videoId)).toList();
  }

  /// Append fresh shorts as you near the end. Serve from the backend's cached
  /// pool first (cheap); only fall back to `refresh` — which rebuilds the pool
  /// from newly-sampled channels (many Piped calls) — when the cached pool has
  /// no new clips left. Forcing a rebuild on every load-more starved the video
  /// stream and the counts of Piped capacity, which stalled playback.
  Future<void> _loadMore() async {
    if (_loadingMore || !_hasMore) return;
    _loadingMore = true;
    try {
      final repo = ref.read(repositoryProvider);
      var fresh = _onlyNew(await repo.shorts(limit: 20));
      if (fresh.isEmpty) {
        fresh = _onlyNew(await repo.shorts(limit: 20, refresh: true));
      }
      if (fresh.isEmpty) {
        if (++_emptyLoadMores >= 3) _hasMore = false;
      } else {
        _emptyLoadMores = 0;
        if (mounted) setState(() => _clips = [..._clips, ...fresh]);
      }
    } catch (_) {
    } finally {
      _loadingMore = false;
    }
  }

  void _markSeen(int i) {
    if (i < 0 || i >= _clips.length) return;
    final id = _clips[i].videoId;
    if (!_seen.add(id)) return;
    ref.read(repositoryProvider).markShortSeen(id);
  }

  void _armSeen(int i) {
    if (_seen.contains(_clips[i].videoId)) return;
    Future.delayed(const Duration(milliseconds: 1200), () {
      if (mounted && _index == i) _markSeen(i);
    });
  }

  void _togglePause() {
    setState(() => _paused = !_paused);
    _applyPlayState();
    // Flash the icon of the state just entered (pause when pausing, play when
    // resuming), fading out.
    _flashIcon = _paused ? LucideIcons.pause : LucideIcons.play;
    _flash.forward(from: 0);
  }

  void _setVolume(double v) {
    setState(() => _volume = v.clamp(0, 100));
    for (final c in _pool.values) {
      c.setVolume(_volume / 100);
    }
  }

  void _toggleLike(String id) {
    setState(() {
      if (_likedIds.remove(id) == false) _likedIds.add(id);
      _dislikedIds.remove(id);
    });
    final d = _detail;
    if (d != null && d.videoId == id) {
      ref.read(repositoryProvider).setLiked(d, _likedIds.contains(id));
    }
  }

  void _toggleDislike(String id) {
    setState(() {
      if (_dislikedIds.remove(id) == false) _dislikedIds.add(id);
      _likedIds.remove(id);
    });
  }

  Future<void> _toggleSubscribe() async {
    final d = _detail;
    if (d == null || d.authorId.isEmpty) return;
    final next = !_subscribed;
    final avatar =
        d.authorThumbnails.isNotEmpty ? d.authorThumbnails.last.url : null;
    setState(() => _subscribed = next);
    try {
      await ref
          .read(repositoryProvider)
          .setSubscribedById(d.authorId, d.author, avatar, next);
    } catch (_) {
      if (mounted) setState(() => _subscribed = !next);
    }
  }

  void _snack(String m) => ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(m)));

  void _share(UiVideo clip) {
    Clipboard.setData(
        ClipboardData(text: Media.absolute('/watch?v=${clip.videoId}')));
    _snack('Link copied');
  }

  void _openComments(UiVideo clip) {
    showModalBottomSheet(
      context: context,
      backgroundColor: const Color(0xFF1A1A1A),
      isScrollControlled: true,
      showDragHandle: true,
      builder: (_) => _CommentsSheet(videoId: clip.videoId),
    );
  }

  /// Save → the playlist maker: add/remove from playlists, or create a new one.
  void _openSave(UiVideo clip) {
    showModalBottomSheet(
      context: context,
      backgroundColor: const Color(0xFF1A1A1A),
      isScrollControlled: true,
      showDragHandle: true,
      builder: (_) => _PlaylistSheet(videoId: clip.videoId, detail: _detail),
    );
  }

  void _openMore(UiVideo clip) {
    showModalBottomSheet(
      context: context,
      backgroundColor: const Color(0xFF1A1A1A),
      showDragHandle: true,
      builder: (ctx) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            _MoreRow(LucideIcons.info, 'Description', () {
              Navigator.pop(ctx);
              _openDescription(clip);
            }),
            _MoreRow(LucideIcons.share2, 'Share', () {
              Navigator.pop(ctx);
              _share(clip);
            }),
            if ((_detail?.authorId ?? '').isNotEmpty)
              _MoreRow(LucideIcons.userRound, 'Go to channel', () {
                Navigator.pop(ctx);
                widget.onOpenChannel?.call(_detail!.authorId);
              }),
          ],
        ),
      ),
    );
  }

  void _openDescription(UiVideo clip) {
    final text = _detail?.description ?? '';
    showModalBottomSheet(
      context: context,
      backgroundColor: const Color(0xFF1A1A1A),
      isScrollControlled: true,
      showDragHandle: true,
      builder: (_) => DraggableScrollableSheet(
        expand: false,
        initialChildSize: 0.5,
        maxChildSize: 0.9,
        builder: (_, controller) => ListView(
          controller: controller,
          padding: const EdgeInsets.fromLTRB(16, 0, 16, 24),
          children: [
            Text(clip.title,
                style:
                    const TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
            const SizedBox(height: 12),
            Text(text.isEmpty ? 'No description.' : text,
                style: const TextStyle(fontSize: 14, height: 1.4)),
          ],
        ),
      ),
    );
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _flash.dispose();
    for (final c in _pool.values) {
      c.dispose();
    }
    _pageController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) {
      return const ColoredBox(color: Colors.black, child: LoadingBox());
    }
    if (_error != null) {
      return ColoredBox(
        color: Colors.black,
        child: ErrorBox(
            message: _error!,
            onRetry: () {
              setState(() {
                _loading = true;
                _error = null;
              });
              _load();
            }),
      );
    }
    if (_clips.isEmpty) {
      return const ColoredBox(
          color: Colors.black, child: EmptyBox(message: 'No clips right now.'));
    }
    return VisibilityDetector(
      key: const Key('clips-visibility'),
      onVisibilityChanged: (info) {
        if (!mounted) return;
        final visible = info.visibleFraction > 0.1;
        if (visible == _visible) return;
        _visible = visible;
        _applyPlayState();
      },
      child: ColoredBox(
        color: Colors.black,
        // Inset below the status bar / camera (matching the Kotlin Shorts screen).
        child: SafeArea(
          top: true,
          bottom: false,
          child: Stack(
            children: [
              PageView.builder(
                controller: _pageController,
                scrollDirection: Axis.vertical,
                itemCount: _clips.length,
                onPageChanged: _onPageChanged,
                itemBuilder: (context, i) {
                  final isCurrent = i == _index;
                  final clip = _clips[i];
                  return _ClipPage(
                    clip: clip,
                    video: isCurrent && _current != null
                        ? _CoverVideo(controller: _current!)
                        : null,
                    onTap: _togglePause,
                    likeCount: isCurrent ? (_detail?.likeCount ?? 0) : 0,
                    commentCount: isCurrent ? _commentCount : null,
                    liked: _likedIds.contains(clip.videoId),
                    disliked: _dislikedIds.contains(clip.videoId),
                    subscribed: isCurrent && _subscribed,
                    onLike: () => _toggleLike(clip.videoId),
                    onDislike: () => _toggleDislike(clip.videoId),
                    onComments: () => _openComments(clip),
                    onShare: () => _share(clip),
                    onSave: () => _openSave(clip),
                    onSubscribe: _toggleSubscribe,
                    onOpenChannel: () {
                      final id = _detail?.authorId ?? clip.authorId;
                      if (id.isNotEmpty) widget.onOpenChannel?.call(id);
                    },
                  );
                },
              ),
              // Centre pause/play flash, fading out.
              IgnorePointer(
                child: Center(
                  child: AnimatedBuilder(
                    animation: _flash,
                    builder: (context, _) {
                      final a = (0.9 * (1 - _flash.value)).clamp(0.0, 0.9);
                      if (a <= 0.02) return const SizedBox.shrink();
                      return Icon(_flashIcon,
                          size: 76, color: Colors.white.withValues(alpha: a));
                    },
                  ),
                ),
              ),
              // Scrubbable progress bar pinned to the bottom of the active clip.
              if (_current != null)
                Positioned(
                  left: 0,
                  right: 0,
                  bottom: 0,
                  child: _Scrubber(controller: _current!),
                ),
              Positioned(
                top: 0,
                left: 0,
                right: 0,
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 4),
                  child: Row(
                    children: [
                      const Spacer(),
                      _ClipsVolume(volume: _volume, onChanged: _setVolume),
                      if (widget.onOpenSearch != null)
                        _TopIcon(LucideIcons.search, widget.onOpenSearch!),
                      _TopIcon(LucideIcons.ellipsisVertical,
                          () => _openMore(_clips[_index])),
                    ],
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Crop-fills the raw video texture to the 9:16 screen: sized to the video's
/// native dimensions and covered with a `FittedBox`, clipping the overflow —
/// same as YouTube Shorts. Nothing shows until a frame is ready, so the poster
/// stays visible meanwhile.
class _CoverVideo extends StatelessWidget {
  const _CoverVideo({required this.controller});
  final VideoPlayerController controller;

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<VideoPlayerValue>(
      valueListenable: controller,
      builder: (context, value, _) {
        if (!value.isInitialized ||
            value.size.width <= 0 ||
            value.size.height <= 0) {
          return const SizedBox.shrink();
        }
        return ClipRect(
          child: FittedBox(
            fit: BoxFit.cover,
            child: SizedBox(
              width: value.size.width,
              height: value.size.height,
              child: VideoPlayer(controller),
            ),
          ),
        );
      },
    );
  }
}

/// Volume control matching the watch player: tap opens a vertical slider; tap
/// again mutes/unmutes. Icon reflects the level.
class _ClipsVolume extends StatefulWidget {
  const _ClipsVolume({required this.volume, required this.onChanged});
  final double volume; // 0..100
  final ValueChanged<double> onChanged;
  @override
  State<_ClipsVolume> createState() => _ClipsVolumeState();
}

class _ClipsVolumeState extends State<_ClipsVolume> {
  final _overlay = OverlayPortalController();
  final _link = LayerLink();
  double _lastNonZero = 100;

  IconData get _icon => widget.volume <= 0
      ? LucideIcons.volumeX
      : (widget.volume < 50 ? LucideIcons.volume1 : LucideIcons.volume2);

  void _onTap() {
    if (_overlay.isShowing) {
      if (widget.volume > 0) {
        _lastNonZero = widget.volume;
        widget.onChanged(0);
      } else {
        widget.onChanged(_lastNonZero > 0 ? _lastNonZero : 100);
      }
    } else {
      _overlay.show();
    }
  }

  @override
  Widget build(BuildContext context) {
    return CompositedTransformTarget(
      link: _link,
      child: OverlayPortal(
        controller: _overlay,
        overlayChildBuilder: (context) => Stack(
          children: [
            Positioned.fill(
              child: GestureDetector(
                behavior: HitTestBehavior.opaque,
                onTap: _overlay.hide,
              ),
            ),
            CompositedTransformFollower(
              link: _link,
              targetAnchor: Alignment.bottomCenter,
              followerAnchor: Alignment.topCenter,
              offset: const Offset(0, 6),
              child: Material(
                color: Colors.transparent,
                child: Container(
                  width: 40,
                  height: 130,
                  decoration: BoxDecoration(
                      color: Colors.black.withValues(alpha: 0.85),
                      borderRadius: BorderRadius.circular(20)),
                  alignment: Alignment.center,
                  child: RotatedBox(
                    quarterTurns: 3,
                    child: SliderTheme(
                      data: SliderThemeData(
                        trackHeight: 3,
                        activeTrackColor: ViewrColors.accent,
                        inactiveTrackColor: Colors.white24,
                        thumbColor: Colors.white,
                        overlayShape: SliderComponentShape.noOverlay,
                        thumbShape:
                            const RoundSliderThumbShape(enabledThumbRadius: 6),
                      ),
                      child: Slider(
                        min: 0,
                        max: 100,
                        value: widget.volume.clamp(0, 100),
                        onChanged: widget.onChanged,
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ],
        ),
        child: IconButton(
          icon: Icon(_icon, color: Colors.white),
          onPressed: _onTap,
        ),
      ),
    );
  }
}

/// The playlist maker: toggle the clip in/out of playlists, or create a new one.
class _PlaylistSheet extends ConsumerStatefulWidget {
  const _PlaylistSheet({required this.videoId, required this.detail});
  final String videoId;
  final VideoDetail? detail;
  @override
  ConsumerState<_PlaylistSheet> createState() => _PlaylistSheetState();
}

class _PlaylistSheetState extends ConsumerState<_PlaylistSheet> {
  late Future<List<PlaylistOption>> _future;
  final _newController = TextEditingController();

  @override
  void initState() {
    super.initState();
    _future = ref.read(repositoryProvider).playlistsFor(widget.videoId);
  }

  @override
  void dispose() {
    _newController.dispose();
    super.dispose();
  }

  void _reload() => setState(() =>
      _future = ref.read(repositoryProvider).playlistsFor(widget.videoId));

  Future<void> _toggle(PlaylistOption p) async {
    final detail = widget.detail;
    if (detail == null) return;
    await ref
        .read(repositoryProvider)
        .togglePlaylist(p.id, detail, !p.hasVideo);
    _reload();
  }

  Future<void> _create() async {
    final name = _newController.text.trim();
    if (name.isEmpty) return;
    await ref.read(repositoryProvider).createPlaylist(name);
    _newController.clear();
    _reload();
  }

  @override
  Widget build(BuildContext context) {
    return DraggableScrollableSheet(
      expand: false,
      initialChildSize: 0.5,
      maxChildSize: 0.9,
      builder: (context, controller) => Column(
        children: [
          const Padding(
            padding: EdgeInsets.fromLTRB(20, 4, 20, 8),
            child: Align(
              alignment: Alignment.centerLeft,
              child: Text('Save to…',
                  style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
            ),
          ),
          Expanded(
            child: FutureBuilder<List<PlaylistOption>>(
              future: _future,
              builder: (context, snap) {
                if (snap.connectionState != ConnectionState.done) {
                  return const Center(child: CircularProgressIndicator());
                }
                final lists = snap.data ?? const [];
                return ListView(
                  controller: controller,
                  children: [
                    for (final p in lists)
                      ListTile(
                        leading: Icon(
                            p.hasVideo
                                ? LucideIcons.check
                                : LucideIcons.plus,
                            color: p.hasVideo ? ViewrColors.accent : null),
                        title: Text(p.title),
                        subtitle: Text('${p.itemCount} videos'),
                        onTap: widget.detail == null ? null : () => _toggle(p),
                      ),
                    Padding(
                      padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
                      child: Row(
                        children: [
                          Expanded(
                            child: TextField(
                              controller: _newController,
                              decoration: const InputDecoration(
                                hintText: 'New playlist',
                                isDense: true,
                              ),
                              onSubmitted: (_) => _create(),
                            ),
                          ),
                          TextButton(
                              onPressed: _create, child: const Text('Create')),
                        ],
                      ),
                    ),
                  ],
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}

class _TopIcon extends StatelessWidget {
  const _TopIcon(this.icon, this.onTap);
  final IconData icon;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => IconButton(
        icon: Icon(icon, color: Colors.white),
        onPressed: onTap,
      );
}

class _MoreRow extends StatelessWidget {
  const _MoreRow(this.icon, this.label, this.onTap);
  final IconData icon;
  final String label;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => ListTile(
        leading: Icon(icon, color: Colors.white),
        title: Text(label, style: const TextStyle(color: Colors.white)),
        onTap: onTap,
      );
}

/// Bottom progress bar that doubles as a scrubber — tap or drag to seek.
class _Scrubber extends StatefulWidget {
  const _Scrubber({required this.controller});
  final VideoPlayerController controller;
  @override
  State<_Scrubber> createState() => _ScrubberState();
}

class _ScrubberState extends State<_Scrubber> {
  double? _dragFraction;

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<VideoPlayerValue>(
      valueListenable: widget.controller,
      builder: (context, value, _) => LayoutBuilder(builder: (context, c) {
        final width = c.maxWidth;
        final dur = value.duration.inMilliseconds;
        final pos = value.position.inMilliseconds;
        final frac =
            _dragFraction ?? (dur > 0 ? (pos / dur).clamp(0.0, 1.0) : 0.0);
        final scrubbing = _dragFraction != null;

        void seek(double f) {
          if (dur <= 0) return;
          widget.controller
              .seekTo(Duration(milliseconds: (dur * f.clamp(0.0, 1.0)).round()));
        }

        return GestureDetector(
        behavior: HitTestBehavior.opaque,
        onHorizontalDragStart: (d) =>
            setState(() => _dragFraction = d.localPosition.dx / width),
        onHorizontalDragUpdate: (d) => setState(
            () => _dragFraction = (d.localPosition.dx / width).clamp(0.0, 1.0)),
        onHorizontalDragEnd: (_) {
          if (_dragFraction != null) seek(_dragFraction!);
          setState(() => _dragFraction = null);
        },
        onTapDown: (d) => seek(d.localPosition.dx / width),
        child: SizedBox(
          height: 24,
          child: Align(
            alignment: Alignment.bottomCenter,
            child: Stack(
              alignment: Alignment.bottomLeft,
              children: [
                Container(height: scrubbing ? 5 : 3, color: const Color(0x55FFFFFF)),
                FractionallySizedBox(
                  widthFactor: frac,
                  child: Container(
                      height: scrubbing ? 5 : 3, color: ViewrColors.accent),
                ),
              ],
            ),
          ),
        ),
      );
    }));
  }
}

class _ClipPage extends StatelessWidget {
  const _ClipPage({
    required this.clip,
    required this.video,
    required this.onTap,
    required this.likeCount,
    required this.commentCount,
    required this.liked,
    required this.disliked,
    required this.subscribed,
    required this.onLike,
    required this.onDislike,
    required this.onComments,
    required this.onShare,
    required this.onSave,
    required this.onSubscribe,
    required this.onOpenChannel,
  });
  final UiVideo clip;
  final Widget? video;
  final VoidCallback onTap;
  final int likeCount;
  final int? commentCount;
  final bool liked;
  final bool disliked;
  final bool subscribed;
  final VoidCallback onLike;
  final VoidCallback onDislike;
  final VoidCallback onComments;
  final VoidCallback onShare;
  final VoidCallback onSave;
  final VoidCallback onSubscribe;
  final VoidCallback onOpenChannel;

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Stack(
        fit: StackFit.expand,
        children: [
          const ColoredBox(color: Colors.black),
          // Poster stays until the video's first frame renders.
          if (video == null && clip.thumbnailUrl.isNotEmpty)
            CachedNetworkImage(imageUrl: clip.thumbnailUrl, fit: BoxFit.cover),
          if (video != null) video!,
          const Positioned(
            left: 0,
            right: 0,
            bottom: 0,
            height: 240,
            child: DecoratedBox(
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  begin: Alignment.topCenter,
                  end: Alignment.bottomCenter,
                  colors: [Colors.transparent, Color(0xB3000000)],
                ),
              ),
            ),
          ),
          Positioned(
            right: 6,
            bottom: 40,
            child: _Actions(
              likeCount: likeCount,
              commentCount: commentCount,
              liked: liked,
              disliked: disliked,
              onLike: onLike,
              onDislike: onDislike,
              onComments: onComments,
              onShare: onShare,
              onSave: onSave,
            ),
          ),
          Positioned(
            left: 12,
            right: 78,
            bottom: 30,
            child: _Meta(
              clip: clip,
              subscribed: subscribed,
              onSubscribe: onSubscribe,
              onOpenChannel: onOpenChannel,
            ),
          ),
        ],
      ),
    );
  }
}

/// The right-side action rail: Like (count) / Dislike / Comments (count) / Share
/// / Save. Like/Dislike keep the animated thumb.
class _Actions extends StatelessWidget {
  const _Actions({
    required this.likeCount,
    required this.commentCount,
    required this.liked,
    required this.disliked,
    required this.onLike,
    required this.onDislike,
    required this.onComments,
    required this.onShare,
    required this.onSave,
  });
  final int likeCount;
  final int? commentCount;
  final bool liked;
  final bool disliked;
  final VoidCallback onLike;
  final VoidCallback onDislike;
  final VoidCallback onComments;
  final VoidCallback onShare;
  final VoidCallback onSave;

  @override
  Widget build(BuildContext context) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        _labeled(
          LikeButton(
            liked: liked,
            size: 28,
            activeColor: ViewrColors.accent,
            onChanged: (_) => onLike(),
          ),
          likeCount > 0 ? Media.compact(likeCount) : 'Like',
        ),
        _labeled(
          LikeButton(
            down: true,
            liked: disliked,
            size: 28,
            activeColor: ViewrColors.accent,
            onChanged: (_) => onDislike(),
          ),
          'Dislike',
        ),
        _btn(LucideIcons.messageCircle,
            commentCount != null ? Media.compact(commentCount!) : 'Comments',
            onComments),
        _btn(LucideIcons.share2, 'Share', onShare),
        _btn(LucideIcons.listPlus, 'Save', onSave),
      ],
    );
  }

  Widget _labeled(Widget icon, String label) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 3),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            icon,
            Text(label,
                style: const TextStyle(color: Colors.white, fontSize: 11)),
          ],
        ),
      );

  Widget _btn(IconData icon, String label, VoidCallback onTap) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 10),
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: onTap,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(icon, color: Colors.white, size: 26),
              const SizedBox(height: 4),
              Text(label,
                  style: const TextStyle(color: Colors.white, fontSize: 11)),
            ],
          ),
        ),
      );
}

/// Bottom-left: avatar + @handle + Subscribe, then a play triangle + title.
class _Meta extends StatelessWidget {
  const _Meta({
    required this.clip,
    required this.subscribed,
    required this.onSubscribe,
    required this.onOpenChannel,
  });
  final UiVideo clip;
  final bool subscribed;
  final VoidCallback onSubscribe;
  final VoidCallback onOpenChannel;

  String get _handle {
    final a = clip.author.trim();
    if (a.isEmpty) return '';
    return a.startsWith('@') ? a : '@${a.replaceAll(RegExp(r'\s+'), '')}';
  }

  @override
  Widget build(BuildContext context) {
    final initial =
        clip.author.trim().isEmpty ? '•' : clip.author.trim()[0].toUpperCase();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            GestureDetector(
              onTap: onOpenChannel,
              child: ClipOval(
                child: Container(
                  width: 34,
                  height: 34,
                  color: const Color(0xFF272727),
                  alignment: Alignment.center,
                  child: clip.avatarUrl.isEmpty
                      ? Text(initial,
                          style: const TextStyle(color: Colors.white))
                      : CachedNetworkImage(
                          imageUrl: clip.avatarUrl,
                          width: 34,
                          height: 34,
                          fit: BoxFit.cover,
                          memCacheWidth: 96),
                ),
              ),
            ),
            const SizedBox(width: 8),
            Flexible(
              child: GestureDetector(
                onTap: onOpenChannel,
                child: Text(_handle,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                        color: Colors.white, fontWeight: FontWeight.w600)),
              ),
            ),
            const SizedBox(width: 10),
            _SubscribeButton(subscribed: subscribed, onTap: onSubscribe),
          ],
        ),
        if (clip.title.isNotEmpty) ...[
          const SizedBox(height: 10),
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Padding(
                padding: EdgeInsets.only(top: 1),
                child: Icon(LucideIcons.play, color: Colors.white, size: 16),
              ),
              const SizedBox(width: 6),
              Expanded(
                child: Text(clip.title,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(color: Colors.white, fontSize: 13)),
              ),
            ],
          ),
        ],
      ],
    );
  }
}

class _SubscribeButton extends StatelessWidget {
  const _SubscribeButton({required this.subscribed, required this.onTap});
  final bool subscribed;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 5),
        decoration: BoxDecoration(
          color: subscribed ? const Color(0x33FFFFFF) : Colors.white,
          borderRadius: BorderRadius.circular(16),
        ),
        child: Text(subscribed ? 'Subscribed' : 'Subscribe',
            style: TextStyle(
                color: subscribed ? Colors.white : Colors.black,
                fontSize: 12,
                fontWeight: FontWeight.w600)),
      ),
    );
  }
}

/// A comments bottom sheet for a clip, mirroring the watch page's comments.
class _CommentsSheet extends ConsumerWidget {
  const _CommentsSheet({required this.videoId});
  final String videoId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final future = ref.read(repositoryProvider).comments(videoId);
    return DraggableScrollableSheet(
      expand: false,
      initialChildSize: 0.6,
      maxChildSize: 0.9,
      builder: (context, controller) => FutureBuilder<CommentsResponse>(
        future: future,
        builder: (context, snap) {
          if (snap.connectionState != ConnectionState.done) {
            return const Center(child: CircularProgressIndicator());
          }
          final comments = snap.data?.comments ?? const [];
          if (comments.isEmpty) {
            return const Center(child: Text('No comments yet.'));
          }
          return ListView.builder(
            controller: controller,
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 24),
            itemCount: comments.length,
            itemBuilder: (context, i) {
              final c = comments[i];
              return Padding(
                padding: const EdgeInsets.symmetric(vertical: 8),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    ClipOval(
                      child: Container(
                        width: 32,
                        height: 32,
                        color: const Color(0xFF272727),
                        child: c.authorThumbnails.isEmpty
                            ? null
                            : CachedNetworkImage(
                                imageUrl:
                                    Media.imageProxy(c.authorThumbnails.last.url),
                                fit: BoxFit.cover,
                                memCacheWidth: 96),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(c.author,
                              style: const TextStyle(
                                  fontSize: 12, color: Color(0xFFAAAAAA))),
                          const SizedBox(height: 2),
                          Text(c.content, style: const TextStyle(fontSize: 14)),
                        ],
                      ),
                    ),
                  ],
                ),
              );
            },
          );
        },
      ),
    );
  }
}
