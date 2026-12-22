import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:scroll_animator/scroll_animator.dart';
import 'package:simple_pip_mode/actions/pip_action.dart';
import 'package:simple_pip_mode/actions/pip_actions_layout.dart';
import 'package:simple_pip_mode/pip_widget.dart';

import '../../../core/providers.dart';
import '../../../core/theme.dart';
import '../../../data/models/library.dart';
import '../../../data/models/video.dart' show VideoDetail;
import '../../../data/scroll_tuning.dart';
import '../../../data/ui_video.dart';
import '../../../playback/quality.dart';
import '../../nav/routes.dart';
import '../../components/animated_scroll_speed.dart';
import '../../components/states.dart';
import '../../components/video_card.dart';
import 'player_controls.dart';
import 'watch_notifier.dart';

// Watch-page palette (from the design tokens).
const _pillBg = Color(0xFF272727);
const _cardBg = Color(0xFF1F1F1F);
const _muted = Color(0xFFAAAAAA);

class WatchScreen extends ConsumerWidget {
  const WatchScreen({
    super.key,
    required this.videoId,
    required this.onOpenVideo,
  });

  final String videoId;
  final void Function(String videoId) onOpenVideo;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final async = ref.watch(watchProvider(videoId));
    final playback = ref.watch(playbackControllerProvider);
    final data = async.asData?.value;
    final quality = data != null
        ? ref.read(repositoryProvider).qualityOptions(data.detail)
        : const <PlaybackOption>[];
    final nextId = (data != null && data.related.isNotEmpty)
        ? data.related.first.videoId
        : null;
    final prevId = playback.prevVideoId.value;

    ViewrPlayer buildPlayer(bool fullscreen) => ViewrPlayer(
          playback: playback,
          qualityOptions: quality,
          fullscreen: fullscreen,
          onMinimize: () {
            playback.minimize();
            if (Navigator.canPop(context)) Navigator.pop(context);
          },
          onSelectQuality: (opt) => playback.switchQuality(opt),
          onNext: nextId != null ? () => onOpenVideo(nextId) : null,
          onPrev: prevId != null ? () => onOpenVideo(prevId) : null,
        );

    // Keyboard shortcuts (web + desktop) — space/k play·pause, ←/→ (±5s),
    // j/l (±10s), f fullscreen, m mute. Autofocus only where a hardware keyboard
    // is expected so the mobile soft keyboard isn't disturbed.
    final wantsKeyboard = kIsWeb ||
        defaultTargetPlatform == TargetPlatform.linux ||
        defaultTargetPlatform == TargetPlatform.macOS ||
        defaultTargetPlatform == TargetPlatform.windows;
    KeyEventResult onKey(FocusNode node, KeyEvent event) {
      if (event is! KeyDownEvent) return KeyEventResult.ignored;
      final b = playback.backend;
      void seek(int s) {
        var t = b.position + Duration(seconds: s);
        if (t < Duration.zero) t = Duration.zero;
        final d = b.duration;
        if (d > Duration.zero && t > d) t = d;
        b.seekTo(t);
      }

      final k = event.logicalKey;
      if (k == LogicalKeyboardKey.space || k == LogicalKeyboardKey.keyK) {
        playback.togglePlayPause();
      } else if (k == LogicalKeyboardKey.arrowLeft) {
        seek(-5);
      } else if (k == LogicalKeyboardKey.arrowRight) {
        seek(5);
      } else if (k == LogicalKeyboardKey.keyJ) {
        seek(-10);
      } else if (k == LogicalKeyboardKey.keyL) {
        seek(10);
      } else if (k == LogicalKeyboardKey.keyF) {
        playback.toggleFullscreen();
      } else if (k == LogicalKeyboardKey.keyM) {
        b.setVolume(b.volume > 0 ? 0 : 100);
      } else {
        return KeyEventResult.ignored;
      }
      return KeyEventResult.handled;
    }

    // In Picture-in-Picture, render ONLY the video (no controls/details) so the
    // PiP window shows just the picture, not the whole UI. `media` layout adds
    // native prev/play-pause/next actions to the PiP window.
    final content = PipWidget(
      pipLayout: PipActionsLayout.media,
      onPipAction: (action) {
        if (action == PipAction.play || action == PipAction.pause) {
          playback.togglePlayPause();
        } else if (action == PipAction.next && nextId != null) {
          onOpenVideo(nextId);
        } else if (action == PipAction.previous && prevId != null) {
          onOpenVideo(prevId);
        }
      },
      pipChild: ColoredBox(
        color: Colors.black,
        child: Center(child: playback.backend.buildVideo(fit: BoxFit.contain)),
      ),
      child: ValueListenableBuilder<bool>(
        valueListenable: playback.fullscreen,
        builder: (context, fullscreen, _) {
          final player = buildPlayer(fullscreen);
          if (fullscreen) {
          // The player fills the whole (landscape) screen; back exits fullscreen.
          return PopScope(
            canPop: false,
            onPopInvokedWithResult: (didPop, _) {
              if (!didPop) playback.setFullscreen(false);
            },
            child: Scaffold(
              backgroundColor: Colors.black,
              body: player,
            ),
          );
        }
        return Scaffold(
          body: SafeArea(
            child: LayoutBuilder(
              builder: (context, constraints) {
                final playerBox =
                    AspectRatio(aspectRatio: 16 / 9, child: player);
                // Wide (web/desktop): two columns — player + details on the left,
                // "Up next" on the right — matching the React web layout.
                final wide = constraints.maxWidth >= 1000;
                Widget details(WatchData data) => wide
                    ? _WideWatch(
                        playerBox: playerBox,
                        data: data,
                        onOpenVideo: onOpenVideo)
                    : Column(
                        children: [
                          playerBox,
                          Expanded(
                            child: _Details(
                                data: data, onOpenVideo: onOpenVideo),
                          ),
                        ],
                      );
                return async.when(
                  loading: () => Column(
                    children: [playerBox, const Expanded(child: LoadingBox())],
                  ),
                  error: (e, _) => Column(
                    children: [
                      playerBox,
                      Expanded(
                        child: ErrorBox(
                          message:
                              e.toString().replaceFirst('Exception: ', ''),
                          onRetry: () =>
                              ref.invalidate(watchProvider(videoId)),
                        ),
                      ),
                    ],
                  ),
                  data: details,
                );
              },
            ),
          ),
        );
        },
      ),
    );
    return Focus(autofocus: wantsKeyboard, onKeyEvent: onKey, child: content);
  }
}

class _Details extends ConsumerStatefulWidget {
  const _Details({
    required this.data,
    required this.onOpenVideo,
    this.wide = false,
    this.playerHeader,
    this.scrollController,
  });
  final WatchData data;
  final void Function(String) onOpenVideo;

  /// Wide (web/desktop) layout: title, channel + actions on one line, then a
  /// description card — with the player scrolling at the top of this column.
  final bool wide;
  final Widget? playerHeader;

  /// The shared page scroll controller (wide), so comments can lazy-load on scroll.
  final ScrollController? scrollController;

  @override
  ConsumerState<_Details> createState() => _DetailsState();
}

class _DetailsState extends ConsumerState<_Details> {
  late bool _liked = widget.data.liked;
  late bool _saved = widget.data.saved;
  late bool _subscribed = widget.data.subscribed;
  late String _notifyLevel = widget.data.notifyLevel;
  bool _disliked = false;
  bool _descExpanded = false;
  bool _commentsOpen = false;

  VideoDetail get _d => widget.data.detail;

  String get _link => Media.absolute('/watch?v=${_d.videoId}');

  void _snack(String msg) => ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(msg)));

  void _toggleLike() {
    setState(() {
      _liked = !_liked;
      if (_liked) _disliked = false;
    });
    ref.read(repositoryProvider).setLiked(_d, _liked);
  }

  void _toggleDislike() => setState(() {
        _disliked = !_disliked;
        if (_disliked) _liked = false;
      });

  void _toggleSave() {
    setState(() => _saved = !_saved);
    ref.read(repositoryProvider).setSaved(_d, _saved);
  }

  void _toggleSubscribe() {
    setState(() => _subscribed = !_subscribed);
    ref.read(repositoryProvider).setSubscribed(_d, _subscribed);
  }

  void _setNotifyLevel(String level) {
    setState(() => _notifyLevel = level);
    ref.read(repositoryProvider).setNotifyLevel(_d.authorId, level);
  }

  void _copyLink() {
    Clipboard.setData(ClipboardData(text: _link));
    _snack('Link copied');
  }

  Widget _actions() => _ActionsRow(
        liked: _liked,
        disliked: _disliked,
        saved: _saved,
        likeCount: _d.likeCount,
        dislikeCount: widget.data.dislikeCount,
        onLike: _toggleLike,
        onDislike: _toggleDislike,
        onSave: _toggleSave,
        onPlaylist: () => _snack('Playlists coming soon'),
        onShare: _copyLink,
        onCopyLink: _copyLink,
        singleLine: widget.wide,
      );

  Widget _commentsCard({bool collapsible = true}) => _CommentsCard(
        videoId: widget.data.detail.videoId,
        comments: widget.data.comments,
        commentCount: widget.data.commentCount,
        collapsible: collapsible,
        open: collapsible ? _commentsOpen : true,
        onToggle: () => setState(() => _commentsOpen = !_commentsOpen),
        scrollController: collapsible ? null : widget.scrollController,
      );

  @override
  Widget build(BuildContext context) {
    final data = widget.data;
    if (widget.wide) return _buildWide(data);
    return ListView(
      children: [
        _VideoInfo(
          detail: _d,
          expanded: _descExpanded,
          onToggle: () => setState(() => _descExpanded = !_descExpanded),
        ),
        _ChannelRow(
          detail: _d,
          subscribed: _subscribed,
          notifyLevel: _notifyLevel,
          onSubscribe: _toggleSubscribe,
          onSetNotifyLevel: _setNotifyLevel,
        ),
        _actions(),
        _commentsCard(),
        if (data.related.isNotEmpty)
          const Padding(
            padding: EdgeInsets.fromLTRB(12, 12, 12, 4),
            child: Text('Up next',
                style: TextStyle(fontWeight: FontWeight.bold, fontSize: 15)),
          ),
        for (final v in data.related)
          VideoRow(video: v, onTap: () => widget.onOpenVideo(v.videoId)),
        const SizedBox(height: 24),
      ],
    );
  }

  // Wide/web left column: player, big title, channel + actions on one line, a
  // description card, then comments. "Up next" lives in the right column.
  Widget _buildWide(WatchData data) {
    final date = Media.dateLabel(_d.published, _d.publishedText);
    final stats = [
      if (_d.viewCount > 0) '${Media.compact(_d.viewCount)} views',
      if (date.isNotEmpty) date,
    ].join('  •  ');
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (widget.playerHeader != null)
          ClipRRect(
            borderRadius: BorderRadius.circular(12),
            child: widget.playerHeader!,
          ),
        const SizedBox(height: 16),
        Text(_d.title,
            style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w600)),
        const SizedBox(height: 12),
        // Channel group (left, fills space so a long name truncates) + action
        // pills flush at the right edge of the video — React `justify-between`.
        Row(
          children: [
            Expanded(
              child: Row(
                children: [
                  // Avatar + name are clickable → the creator's channel page.
                  Flexible(
                    child: InkWell(
                      onTap: () => context.push(Routes.channel(_d.authorId)),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          ChannelAvatar(video: _d.toUi(), size: 40),
                          const SizedBox(width: 12),
                          Flexible(
                            child: Column(
                              mainAxisSize: MainAxisSize.min,
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(_d.author,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(
                                        fontWeight: FontWeight.w600)),
                                if (_d.subCountText.isNotEmpty)
                                  Text(_d.subCountText,
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: const TextStyle(
                                          fontSize: 12, color: _muted)),
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(width: 16),
                  if (_subscribed)
                    _SubscribedButton(
                      notifyLevel: _notifyLevel,
                      onSetNotifyLevel: _setNotifyLevel,
                      onUnsubscribe: _toggleSubscribe,
                    )
                  else
                    FilledButton(
                      onPressed: _toggleSubscribe,
                      style: FilledButton.styleFrom(
                        shape: RoundedCornerShape(23),
                        minimumSize: const Size(0, 46),
                      ),
                      child: const Text('Subscribe'),
                    ),
                ],
              ),
            ),
            const SizedBox(width: 16),
            _actions(),
          ],
        ),
        const SizedBox(height: 16),
        // Description card (views/date + collapsible description).
        InkWell(
          onTap: () => setState(() => _descExpanded = !_descExpanded),
          borderRadius: BorderRadius.circular(12),
          child: Container(
            width: double.infinity,
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
                color: _cardBg, borderRadius: BorderRadius.circular(12)),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (stats.isNotEmpty)
                  Text(stats,
                      style: const TextStyle(fontWeight: FontWeight.w600)),
                if (_d.description.isNotEmpty) ...[
                  const SizedBox(height: 8),
                  Text(
                    Media.stripHtml(_d.description),
                    maxLines: _descExpanded ? null : 3,
                    overflow: _descExpanded ? null : TextOverflow.ellipsis,
                    style: const TextStyle(fontSize: 13, height: 1.4),
                  ),
                  const SizedBox(height: 6),
                  Text(_descExpanded ? 'Show less' : 'Show more',
                      style: const TextStyle(
                          fontWeight: FontWeight.w600, color: _muted)),
                ],
              ],
            ),
          ),
        ),
        const SizedBox(height: 12),
        _commentsCard(collapsible: false),
      ],
    );
  }
}

// ── Title + description + stat chips ─────────────────────────────────────────

class _VideoInfo extends StatelessWidget {
  const _VideoInfo(
      {required this.detail, required this.expanded, required this.onToggle});
  final VideoDetail detail;
  final bool expanded;
  final VoidCallback onToggle;

  @override
  Widget build(BuildContext context) {
    final date = Media.dateLabel(detail.published, detail.publishedText);
    return InkWell(
      onTap: onToggle,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(
                  child: Text(detail.title,
                      style: const TextStyle(
                          fontSize: 16, fontWeight: FontWeight.bold)),
                ),
                Padding(
                  padding: const EdgeInsets.only(left: 8),
                  child: Icon(expanded ? LucideIcons.chevronUp : LucideIcons.chevronDown,
                      color: _muted),
                ),
              ],
            ),
            if (expanded && detail.description.isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(top: 6),
                child: Text(Media.stripHtml(detail.description),
                    style: const TextStyle(fontSize: 13, color: _muted)),
              ),
            Padding(
              padding: const EdgeInsets.only(top: 12),
              child: Row(
                children: [
                  if (detail.viewCount > 0) ...[
                    _StatChip(
                        icon: LucideIcons.eye,
                        value: Media.compact(detail.viewCount)),
                    const SizedBox(width: 20),
                  ],
                  if (date.isNotEmpty)
                    _StatChip(icon: LucideIcons.calendar, value: date),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _StatChip extends StatelessWidget {
  const _StatChip({required this.icon, required this.value});
  final IconData icon;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          width: 28,
          height: 28,
          decoration: BoxDecoration(
              color: _pillBg, borderRadius: BorderRadius.circular(8)),
          alignment: Alignment.center,
          child: Icon(icon, size: 16, color: _muted),
        ),
        const SizedBox(width: 8),
        Text(value, style: const TextStyle(fontSize: 13)),
      ],
    );
  }
}

// ── Channel + subscribe ──────────────────────────────────────────────────────

class _ChannelRow extends StatelessWidget {
  const _ChannelRow({
    required this.detail,
    required this.subscribed,
    required this.notifyLevel,
    required this.onSubscribe,
    required this.onSetNotifyLevel,
  });

  final VideoDetail detail;
  final bool subscribed;
  final String notifyLevel;
  final VoidCallback onSubscribe;
  final void Function(String) onSetNotifyLevel;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
      child: Row(
        children: [
          Expanded(
            child: InkWell(
              onTap: () => context.push(Routes.channel(detail.authorId)),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  ChannelAvatar(video: detail.toUi(), size: 40),
                  const SizedBox(width: 12),
                  Flexible(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(detail.author,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style:
                                const TextStyle(fontWeight: FontWeight.w600)),
                        if (detail.subCountText.isNotEmpty)
                          Text(detail.subCountText,
                              style:
                                  const TextStyle(fontSize: 12, color: _muted)),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
          if (subscribed)
            _SubscribedButton(
              notifyLevel: notifyLevel,
              onSetNotifyLevel: onSetNotifyLevel,
              onUnsubscribe: onSubscribe,
            )
          else
            FilledButton(
              onPressed: onSubscribe,
              style: FilledButton.styleFrom(
                shape: RoundedCornerShape(23),
                minimumSize: const Size(0, 46),
              ),
              child: const Text('Subscribe'),
            ),
        ],
      ),
    );
  }
}

class _SubscribedButton extends StatelessWidget {
  const _SubscribedButton({
    required this.notifyLevel,
    required this.onSetNotifyLevel,
    required this.onUnsubscribe,
  });
  final String notifyLevel;
  final void Function(String) onSetNotifyLevel;
  final VoidCallback onUnsubscribe;

  @override
  Widget build(BuildContext context) {
    return PopupMenuButton<String>(
      onSelected: (v) =>
          v == 'unsub' ? onUnsubscribe() : onSetNotifyLevel(v),
      offset: const Offset(0, 52),
      shape:
          RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      itemBuilder: (_) => [
        _notifyItem('All', 'all', LucideIcons.bellRing),
        _notifyItem('Personalised', 'personalized', LucideIcons.bell),
        _notifyItem('None', 'none', LucideIcons.bellOff),
        const PopupMenuItem(
          value: 'unsub',
          child: Row(
            children: [
              Icon(LucideIcons.trash2, size: 18, color: _muted),
              SizedBox(width: 12),
              Text('Unsubscribe', style: TextStyle(color: _muted)),
            ],
          ),
        ),
      ],
      child: Container(
        height: 46,
        padding: const EdgeInsets.symmetric(horizontal: 16),
        decoration: BoxDecoration(
            color: _pillBg, borderRadius: BorderRadius.circular(23)),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(
                notifyLevel == 'none'
                    ? LucideIcons.bellOff
                    : LucideIcons.bell,
                size: 18),
            const SizedBox(width: 6),
            const Text('Subscribed'),
            const Icon(LucideIcons.chevronDown, size: 18),
          ],
        ),
      ),
    );
  }

  PopupMenuItem<String> _notifyItem(String label, String level, IconData icon) {
    final selected = notifyLevel == level;
    final color = selected ? const Color(0xFFF1F1F1) : _muted;
    return PopupMenuItem(
      value: level,
      child: Row(
        children: [
          Icon(icon, size: 18, color: color),
          const SizedBox(width: 12),
          Expanded(child: Text(label, style: TextStyle(color: color))),
          if (selected)
            const Icon(LucideIcons.check, size: 18, color: Color(0xFFF1F1F1)),
        ],
      ),
    );
  }
}

// ── Action pills (like/dislike, share, save, playlist, more) ─────────────────

class _ActionsRow extends StatelessWidget {
  const _ActionsRow({
    required this.liked,
    required this.disliked,
    required this.saved,
    required this.likeCount,
    required this.dislikeCount,
    required this.onLike,
    required this.onDislike,
    required this.onSave,
    required this.onPlaylist,
    required this.onShare,
    required this.onCopyLink,
    this.singleLine = false,
  });

  final bool liked;
  final bool disliked;
  final bool saved;
  final int likeCount;
  final int dislikeCount;
  final VoidCallback onLike;
  final VoidCallback onDislike;
  final VoidCallback onSave;
  final VoidCallback onPlaylist;
  final VoidCallback onShare;
  final VoidCallback onCopyLink;

  /// Wide layout: lay the pills out on one fixed line (no horizontal scroll).
  final bool singleLine;

  @override
  Widget build(BuildContext context) {
    final row = Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        _LikeDislikePill(
            liked: liked,
            disliked: disliked,
            likeCount: likeCount,
            dislikeCount: dislikeCount,
            onLike: onLike,
            onDislike: onDislike,
          ),
          const SizedBox(width: 8),
          _IconPill(icon: LucideIcons.share2, label: 'Share', onTap: onShare),
          const SizedBox(width: 8),
          _IconPill(
            active: saved,
            icon: saved ? LucideIcons.check : LucideIcons.clock,
            label: saved ? 'Saved' : 'Save',
            onTap: onSave,
          ),
          const SizedBox(width: 8),
          _IconPill(
              icon: LucideIcons.listPlus,
              label: 'Save to playlist',
              onTap: onPlaylist),
          const SizedBox(width: 8),
          PopupMenuButton<String>(
            onSelected: (v) => v == 'copy' ? onCopyLink() : onShare(),
            itemBuilder: (_) => const [
              PopupMenuItem(value: 'copy', child: Text('Copy link')),
              PopupMenuItem(value: 'share', child: Text('Share')),
            ],
            child: const _PillCircle(child: Icon(LucideIcons.ellipsisVertical, size: 22)),
          ),
        ],
      );
    if (singleLine) return row;
    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
      child: row,
    );
  }
}

class _LikeDislikePill extends StatelessWidget {
  const _LikeDislikePill({
    required this.liked,
    required this.disliked,
    required this.likeCount,
    required this.dislikeCount,
    required this.onLike,
    required this.onDislike,
  });
  final bool liked;
  final bool disliked;
  final int likeCount;
  final int dislikeCount;
  final VoidCallback onLike;
  final VoidCallback onDislike;

  @override
  Widget build(BuildContext context) {
    const accent = Color(0xFF3B82F6);
    final onBg = Theme.of(context).colorScheme.onSurface;
    return Container(
      height: 46,
      decoration: BoxDecoration(
          color: _pillBg, borderRadius: BorderRadius.circular(23)),
      child: Row(
        children: [
          InkWell(
            onTap: onLike,
            child: Padding(
              padding: const EdgeInsets.only(left: 18, right: 14),
              child: Row(
                children: [
                  Icon(liked ? LucideIcons.thumbsUp : LucideIcons.thumbsUp,
                      size: 22, color: liked ? accent : onBg),
                  const SizedBox(width: 8),
                  Text(likeCount > 0 ? Media.compact(likeCount) : 'Like',
                      style: TextStyle(
                          fontWeight: FontWeight.w600,
                          color: liked ? accent : onBg)),
                ],
              ),
            ),
          ),
          Container(width: 1, height: 26, color: const Color(0x33FFFFFF)),
          InkWell(
            onTap: onDislike,
            child: Padding(
              padding: const EdgeInsets.only(left: 14, right: 18),
              child: Row(
                children: [
                  Icon(disliked ? LucideIcons.thumbsDown : LucideIcons.thumbsDown,
                      size: 22, color: disliked ? accent : onBg),
                  if (dislikeCount > 0) ...[
                    const SizedBox(width: 8),
                    Text(Media.compact(dislikeCount),
                        style: TextStyle(
                            fontWeight: FontWeight.w600,
                            color: disliked ? accent : onBg)),
                  ],
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _IconPill extends StatelessWidget {
  const _IconPill({
    this.active = false,
    required this.icon,
    required this.label,
    required this.onTap,
  });
  final bool active;
  final IconData icon;
  final String label;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final fg = active
        ? const Color(0xFF3B82F6)
        : Theme.of(context).colorScheme.onSurface;
    return _PillCircle(
      onTap: onTap,
      child: Icon(icon, size: 22, color: fg, semanticLabel: label),
    );
  }
}

class _PillCircle extends StatelessWidget {
  const _PillCircle({required this.child, this.onTap});
  final Widget child;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      customBorder: const CircleBorder(),
      child: Container(
        width: 46,
        height: 46,
        decoration: const BoxDecoration(color: _pillBg, shape: BoxShape.circle),
        alignment: Alignment.center,
        child: child,
      ),
    );
  }
}

// ── Comments ─────────────────────────────────────────────────────────────────

class _CommentsCard extends ConsumerStatefulWidget {
  const _CommentsCard({
    required this.videoId,
    required this.comments,
    required this.commentCount,
    required this.open,
    required this.onToggle,
    this.collapsible = true,
    this.scrollController,
  });
  final String videoId;
  final List<Comment> comments;
  final int? commentCount;
  final bool open;
  final VoidCallback onToggle;

  /// Web watch page shows comments always-expanded under a plain heading (no
  /// card, no toggle) — the React layout. Mobile keeps the collapsible card.
  final bool collapsible;

  /// Shared page controller (web): lazy-load deeper comments as it nears bottom.
  final ScrollController? scrollController;

  @override
  ConsumerState<_CommentsCard> createState() => _CommentsCardState();
}

class _CommentsCardState extends ConsumerState<_CommentsCard> {
  static const _page = 20;
  late List<Comment> _comments = widget.comments;
  late int _limit = widget.comments.length < _page ? _page : widget.comments.length;
  late bool _hasMore = widget.comments.length >= _page;
  bool _loading = false;

  @override
  void initState() {
    super.initState();
    widget.scrollController?.addListener(_onScroll);
  }

  @override
  void dispose() {
    widget.scrollController?.removeListener(_onScroll);
    super.dispose();
  }

  void _onScroll() {
    final c = widget.scrollController;
    if (c == null || !c.hasClients || _loading || !_hasMore) return;
    if (c.position.pixels >= c.position.maxScrollExtent - 900) _loadMore();
  }

  Future<void> _loadMore() async {
    if (_loading || !_hasMore) return;
    setState(() => _loading = true);
    try {
      final res = await ref
          .read(repositoryProvider)
          .comments(widget.videoId, limit: _limit + _page);
      if (!mounted) return;
      setState(() {
        // Backend returns the running depth from the top; a grown list means
        // there was more. If it didn't grow, we've reached the end.
        _hasMore = res.hasMore && res.comments.length > _comments.length;
        if (res.comments.length > _comments.length) _comments = res.comments;
        _limit += _page;
      });
    } catch (_) {
      if (mounted) setState(() => _hasMore = false);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Widget _list() => _comments.isEmpty
      ? const Padding(
          padding: EdgeInsets.all(16),
          child: Text('No comments yet',
              style: TextStyle(color: _muted, fontSize: 13)),
        )
      : Column(
          children: [
            for (final c in _comments) _CommentItem(c),
            // Scroll-driven (web): show a spinner while auto-loading. Otherwise a
            // tappable "Show more comments".
            if (_hasMore)
              if (widget.scrollController != null)
                const Padding(
                  padding: EdgeInsets.all(16),
                  child: Center(
                    child: SizedBox(
                      width: 20,
                      height: 20,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    ),
                  ),
                )
              else
                _LoadMoreComments(loading: _loading, onTap: _loadMore),
          ],
        );

  @override
  Widget build(BuildContext context) {
    final total =
        widget.commentCount ?? (_comments.isNotEmpty ? _comments.length : null);
    // Web: plain heading + always-shown list (no collapsible card).
    if (!widget.collapsible) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(
            padding: const EdgeInsets.only(top: 8, bottom: 8),
            child: Text(
              total != null && total > 0
                  ? 'Comments (${Media.compact(total)})'
                  : 'Comments',
              style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 18),
            ),
          ),
          _list(),
        ],
      );
    }
    final open = widget.open;
    final top = _comments.isNotEmpty ? _comments.first : null;
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
      child: Container(
        decoration: BoxDecoration(
            color: _cardBg, borderRadius: BorderRadius.circular(12)),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            InkWell(
              onTap: widget.onToggle,
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            total != null && total > 0
                                ? 'Comments (${Media.compact(total)})'
                                : 'Comments',
                            style: const TextStyle(
                                fontWeight: FontWeight.bold, fontSize: 15),
                          ),
                        ),
                        Icon(open ? LucideIcons.chevronUp : LucideIcons.chevronDown,
                            color: _muted),
                      ],
                    ),
                    if (!open && top != null)
                      Padding(
                        padding: const EdgeInsets.only(top: 8),
                        child: _CommentPreview(top),
                      ),
                  ],
                ),
              ),
            ),
            if (open)
              Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: _comments.isEmpty
                    ? const Padding(
                        padding: EdgeInsets.all(16),
                        child: Text('No comments yet',
                            style: TextStyle(color: _muted, fontSize: 13)),
                      )
                    : Column(
                        children: [
                          for (final c in _comments) _CommentItem(c),
                          if (_hasMore)
                            _LoadMoreComments(
                                loading: _loading, onTap: _loadMore),
                        ],
                      ),
              ),
          ],
        ),
      ),
    );
  }
}

class _LoadMoreComments extends StatelessWidget {
  const _LoadMoreComments({required this.loading, required this.onTap});
  final bool loading;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: loading ? null : onTap,
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 14),
        child: Center(
          child: loading
              ? const SizedBox(
                  width: 18,
                  height: 18,
                  child: CircularProgressIndicator(strokeWidth: 2))
              : const Text('Show more comments',
                  style: TextStyle(
                      color: ViewrColors.accent,
                      fontSize: 13,
                      fontWeight: FontWeight.w600)),
        ),
      ),
    );
  }
}

class _CommentPreview extends StatelessWidget {
  const _CommentPreview(this.c);
  final Comment c;
  @override
  Widget build(BuildContext context) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        _CommentAvatar(c, 28),
        const SizedBox(width: 10),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              if (c.author.isNotEmpty)
                Text(c.author,
                    style: const TextStyle(fontSize: 12, color: _muted)),
              Padding(
                padding: const EdgeInsets.only(top: 2),
                child: Text(Media.stripHtml(c.content),
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontSize: 13, color: _muted)),
              ),
            ],
          ),
        ),
      ],
    );
  }
}

class _CommentItem extends StatelessWidget {
  const _CommentItem(this.c);
  final Comment c;
  @override
  Widget build(BuildContext context) {
    final head = [c.author, c.publishedText].where((s) => s.isNotEmpty).join(' • ');
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _CommentAvatar(c, 32),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(head, style: const TextStyle(fontSize: 12, color: _muted)),
                Padding(
                  padding: const EdgeInsets.only(top: 2),
                  child: Text(Media.stripHtml(c.content),
                      style: const TextStyle(fontSize: 13)),
                ),
                if (c.likeCount > 0)
                  Padding(
                    padding: const EdgeInsets.only(top: 2),
                    child: Text('${c.likeCount} likes',
                        style: const TextStyle(fontSize: 11, color: _muted)),
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _CommentAvatar extends StatelessWidget {
  const _CommentAvatar(this.c, this.size);
  final Comment c;
  final double size;
  @override
  Widget build(BuildContext context) {
    final url = c.authorThumbnails.isNotEmpty
        ? Media.imageProxy(c.authorThumbnails.first.url)
        : '';
    final name = c.author.replaceFirst('@', '').trim();
    final initial = name.isEmpty ? '•' : name[0].toUpperCase();
    final fallback = Text(initial,
        style: const TextStyle(color: Color(0xFFF1F1F1), fontSize: 13));
    return ClipOval(
      child: Container(
        width: size,
        height: size,
        color: _pillBg,
        alignment: Alignment.center,
        child: url.isEmpty
            ? fallback
            : CachedNetworkImage(
                imageUrl: url,
                width: size,
                height: size,
                fit: BoxFit.cover,
                memCacheWidth: 128,
                errorWidget: (_, __, ___) => fallback,
              ),
      ),
    );
  }
}

// ── Wide (web/desktop) two-column watch layout ───────────────────────────────

/// Player + details scroll on the left, "Up next" on the right — the YouTube /
/// React web watch layout. The player lives at the top of the left column so it
/// scrolls with the page.
class _WideWatch extends StatefulWidget {
  const _WideWatch({
    required this.playerBox,
    required this.data,
    required this.onOpenVideo,
  });

  final Widget playerBox;
  final WatchData data;
  final void Function(String) onOpenVideo;

  @override
  State<_WideWatch> createState() => _WideWatchState();
}

class _WideWatchState extends State<_WideWatch> {
  // Same momentum wheel scrolling as the home feed so the watch page isn't steppy.
  final ScrollController _controller = kIsWeb
      ? SpeedAnimatedScrollController(
          animationFactory: const ChromiumEaseInOut(),
          speed: webScrollSpeed(),
        )
      : ScrollController();

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final data = widget.data;
    // One page scroll for both columns (React `lg:flex`), centered and capped at
    // 1600px so the player isn't oversized on 4K.
    return SingleChildScrollView(
      controller: _controller,
      child: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 1600),
          child: Padding(
            padding: const EdgeInsets.fromLTRB(24, 16, 24, 32),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(
                  child: _Details(
                    data: data,
                    onOpenVideo: widget.onOpenVideo,
                    wide: true,
                    playerHeader: widget.playerBox,
                    scrollController: _controller,
                  ),
                ),
                const SizedBox(width: 24),
                SizedBox(
                  width: 384,
                  child: _UpNextList(
                    related: data.related,
                    seedId: data.detail.videoId,
                    onOpenVideo: widget.onOpenVideo,
                    scrollController: _controller,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _UpNextList extends ConsumerStatefulWidget {
  const _UpNextList({
    required this.related,
    required this.seedId,
    required this.onOpenVideo,
    this.scrollController,
  });
  final List<UiVideo> related;
  final String seedId;
  final void Function(String) onOpenVideo;
  final ScrollController? scrollController;

  @override
  ConsumerState<_UpNextList> createState() => _UpNextListState();
}

class _UpNextListState extends ConsumerState<_UpNextList> {
  late List<UiVideo> _videos = List.of(widget.related);
  final _seen = <String>{};
  bool _loading = false;
  bool _exhausted = false;

  @override
  void initState() {
    super.initState();
    _seen
      ..addAll(widget.related.map((v) => v.videoId))
      ..add(widget.seedId);
    widget.scrollController?.addListener(_onScroll);
  }

  @override
  void dispose() {
    widget.scrollController?.removeListener(_onScroll);
    super.dispose();
  }

  void _onScroll() {
    final c = widget.scrollController;
    if (c == null || !c.hasClients || _loading || _exhausted) return;
    if (c.position.pixels >= c.position.maxScrollExtent - 900) _loadMore();
  }

  // Fetch the next seeded batch (React RelatedFeed): over-fetch, drop dupes,
  // append. Exhausted once nothing new comes back.
  Future<void> _loadMore() async {
    if (_loading || _exhausted) return;
    setState(() => _loading = true);
    try {
      final more = await ref
          .read(repositoryProvider)
          .relatedMore(widget.seedId, exclude: _seen.toList(), limit: 40);
      final fresh = more.where((v) => _seen.add(v.videoId)).take(15).toList();
      if (!mounted) return;
      setState(() {
        if (fresh.isEmpty) {
          _exhausted = true;
        } else {
          _videos = [..._videos, ...fresh];
        }
      });
    } catch (_) {
      if (mounted) setState(() => _exhausted = true);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_videos.isEmpty) return const SizedBox.shrink();
    // A plain Column — the shared page SingleChildScrollView scrolls it.
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Padding(
          padding: EdgeInsets.fromLTRB(0, 0, 0, 12),
          child: Text('Up next',
              style: TextStyle(fontWeight: FontWeight.w500, fontSize: 14)),
        ),
        for (final v in _videos)
          VideoRow(
            video: v,
            onTap: () => widget.onOpenVideo(v.videoId),
            onSaveLater: (vid) =>
                ref.read(repositoryProvider).saveLaterCard(vid),
            onNotInterested: (vid) {
              ref.read(repositoryProvider).notInterested(vid);
              setState(() =>
                  _videos.removeWhere((x) => x.videoId == vid.videoId));
            },
            onBlockChannel: (vid) {
              ref.read(repositoryProvider).blockChannel(vid);
              setState(() => _videos.removeWhere((x) =>
                  x.authorId.isNotEmpty && x.authorId == vid.authorId));
            },
          ),
        if (_loading)
          const Padding(
            padding: EdgeInsets.all(16),
            child: Center(
              child: SizedBox(
                width: 20,
                height: 20,
                child: CircularProgressIndicator(strokeWidth: 2),
              ),
            ),
          ),
      ],
    );
  }
}

/// Rounded-rect shape helper matching the Kotlin `RoundedCornerShape(23.dp)`.
// ignore: non_constant_identifier_names
RoundedRectangleBorder RoundedCornerShape(double r) =>
    RoundedRectangleBorder(borderRadius: BorderRadius.circular(r));
