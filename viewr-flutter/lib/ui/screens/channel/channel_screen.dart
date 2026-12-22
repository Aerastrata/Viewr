import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:scroll_animator/scroll_animator.dart';

import '../../../core/providers.dart';
import '../../../data/models/library.dart';
import '../../../data/scroll_tuning.dart';
import '../../../data/ui_video.dart';
import '../../components/animated_scroll_speed.dart';
import '../../components/states.dart';
import '../../components/subscribe_button.dart';
import '../../components/viewr_header.dart' show kWideLayoutBreakpoint;
import '../library/library_list_screen.dart'
    show LibraryVideoRow, LibraryListScreen;

enum _Tab { home, videos, live, playlists }

enum _Sort { latest, popular, oldest }

/// A creator's page, YouTube-style: banner + avatar + name + subscribe, then
/// tabs (Home / Videos / Live). Home leads with a featured popular upload and
/// horizontal "Popular" / "Latest" shelves; Videos is the full list with sort
/// chips. Shorts/Playlists tabs are omitted — the backend has no endpoints for
/// them yet.
class ChannelScreen extends ConsumerStatefulWidget {
  const ChannelScreen({
    super.key,
    required this.channelId,
    required this.onOpenVideo,
  });
  final String channelId;
  final void Function(String videoId) onOpenVideo;

  @override
  ConsumerState<ChannelScreen> createState() => _ChannelScreenState();
}

class _ChannelScreenState extends ConsumerState<ChannelScreen> {
  ChannelInfo? _info;
  List<UiVideo> _latest = const [];
  List<UiVideo> _popular = const [];
  List<UiVideo> _live = const [];
  List<ChannelPlaylist> _playlists = const [];
  bool _loading = true;
  bool _subscribed = false;
  String _notifyLevel = 'all';
  bool _busy = false;
  String? _error;
  String _featuredDesc = '';

  _Tab _tab = _Tab.home;
  _Sort _sort = _Sort.latest;
  bool _liveLoaded = false;

  // Momentum wheel scrolling on web, like the feed/watch page.
  final ScrollController _controller = kIsWeb
      ? SpeedAnimatedScrollController(
          animationFactory: const ChromiumEaseInOut(),
          speed: webScrollSpeed(),
        )
      : ScrollController();

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    final repo = ref.read(repositoryProvider);
    try {
      final results = await Future.wait([
        repo.channelInfo(widget.channelId),
        repo.channelVideos(widget.channelId, sort: 'latest'),
        repo.channelVideos(widget.channelId, sort: 'popular'),
        repo.isSubscribed(widget.channelId),
        repo.notifyLevel(widget.channelId),
      ]);
      if (!mounted) return;
      setState(() {
        _info = results[0] as ChannelInfo?;
        _latest = results[1] as List<UiVideo>;
        _popular = results[2] as List<UiVideo>;
        _subscribed = results[3] as bool;
        _notifyLevel = results[4] as String;
        _loading = false;
      });
      // The spotlight video's description (YouTube shows a snippet beside it).
      // Fetched lazily so it doesn't hold up the page.
      if (_popular.isNotEmpty) {
        repo.video(_popular.first.videoId).then((d) {
          if (mounted) setState(() => _featuredDesc = Media.stripHtml(d.description));
        }, onError: (_) {});
      }
      // Playlists load separately (Piped playlist-tab extraction can be slow) so
      // they don't hold up the page; the Home shelf + Playlists tab fill in when ready.
      repo.channelPlaylists(widget.channelId).then((p) {
        if (mounted) setState(() => _playlists = p);
      });
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = e.toString().replaceFirst('Exception: ', '');
          _loading = false;
        });
      }
    }
  }

  Future<void> _ensureLive() async {
    if (_liveLoaded) return;
    _liveLoaded = true;
    final live = await ref.read(repositoryProvider).channelLive(widget.channelId);
    if (mounted) setState(() => _live = live);
  }

  Future<void> _setSort(_Sort s) async {
    setState(() => _sort = s);
    final name = s.name;
    final vids =
        await ref.read(repositoryProvider).channelVideos(widget.channelId, sort: name);
    if (mounted && _sort == s) {
      setState(() {
        if (s == _Sort.latest) _latest = vids;
        _sortedVideos = vids;
      });
    }
  }

  List<UiVideo> _sortedVideos = const [];

  Future<void> _toggleSubscribe() async {
    final info = _info;
    if (info == null || _busy) return;
    final next = !_subscribed;
    setState(() {
      _subscribed = next;
      _busy = true;
    });
    try {
      await ref.read(repositoryProvider).setSubscribedById(
            widget.channelId,
            info.author,
            info.authorThumbnails.isNotEmpty
                ? info.authorThumbnails.last.url
                : null,
            next,
          );
    } catch (_) {
      if (mounted) setState(() => _subscribed = !next);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  void _setNotify(String level) {
    setState(() => _notifyLevel = level);
    ref.read(repositoryProvider).setNotifyLevel(widget.channelId, level);
  }

  @override
  Widget build(BuildContext context) {
    // On wide layouts the web chrome supplies the top bar; only phones need the
    // per-page AppBar (for the back button).
    final wide = MediaQuery.sizeOf(context).width >= kWideLayoutBreakpoint;
    return Scaffold(
      appBar: wide ? null : AppBar(title: Text(_info?.author ?? '')),
      body: _loading
          ? const LoadingBox()
          : _error != null
              ? ErrorBox(message: _error!, onRetry: () {
                  setState(() {
                    _loading = true;
                    _error = null;
                  });
                  _load();
                })
              : ListView(
                  controller: _controller,
                  padding: EdgeInsets.zero,
                  children: [
                    _ChannelHeader(
                      info: _info,
                      subscribed: _subscribed,
                      notifyLevel: _notifyLevel,
                      onToggle: _toggleSubscribe,
                      onSetNotifyLevel: _setNotify,
                    ),
                    _TabBar(
                      tab: _tab,
                      onSelect: (t) {
                        setState(() => _tab = t);
                        if (t == _Tab.live) _ensureLive();
                        if (t == _Tab.videos && _sortedVideos.isEmpty) {
                          _sortedVideos = _latest;
                        }
                      },
                    ),
                    ..._tabContent(),
                    const SizedBox(height: 24),
                  ],
                ),
    );
  }

  List<Widget> _tabContent() {
    switch (_tab) {
      case _Tab.home:
        return _homeContent();
      case _Tab.videos:
        return _videosContent();
      case _Tab.live:
        return [
          if (!_liveLoaded)
            const Padding(
                padding: EdgeInsets.all(32),
                child: Center(child: CircularProgressIndicator()))
          else if (_live.isEmpty)
            const Padding(
                padding: EdgeInsets.all(32),
                child: Center(child: Text('No livestreams.')))
          else
            for (final v in _live)
              LibraryVideoRow(video: v, onTap: widget.onOpenVideo),
        ];
      case _Tab.playlists:
        return [
          if (_playlists.isEmpty)
            const Padding(
                padding: EdgeInsets.all(32),
                child: Center(child: Text('No playlists.')))
          else
            for (final p in _playlists)
              _PlaylistRow(playlist: p, onTap: () => _openPlaylist(p)),
        ];
    }
  }

  void _openPlaylist(ChannelPlaylist p) {
    Navigator.of(context).push(MaterialPageRoute(
      builder: (_) => LibraryListScreen(
        title: p.title,
        future: ref.read(repositoryProvider).ytPlaylistVideos(p.playlistId),
        onOpenVideo: widget.onOpenVideo,
      ),
    ));
  }

  List<Widget> _homeContent() {
    final featured = _popular.isNotEmpty ? _popular.first : null;
    final popularRest = _popular.length > 1 ? _popular.sublist(1) : const <UiVideo>[];
    // "For you": an interleave of the creator's popular + latest, deduped.
    final forYou = <UiVideo>[];
    final seen = <String>{};
    for (var i = 0; i < 10; i++) {
      if (i < _latest.length && seen.add(_latest[i].videoId)) {
        forYou.add(_latest[i]);
      }
      if (i < _popular.length && seen.add(_popular[i].videoId)) {
        forYou.add(_popular[i]);
      }
    }
    return [
      if (featured != null)
        _FeaturedVideo(
            video: featured,
            description: _featuredDesc,
            onTap: widget.onOpenVideo),
      if (forYou.isNotEmpty) ...[
        const _SectionHeader('For you'),
        _HorizontalRow(videos: forYou, onOpen: widget.onOpenVideo),
      ],
      if (popularRest.isNotEmpty) ...[
        const _SectionHeader('Popular'),
        _HorizontalRow(videos: popularRest, onOpen: widget.onOpenVideo),
      ],
      if (_latest.isNotEmpty) ...[
        _SectionHeader('Latest', onSeeAll: () => setState(() {
              _tab = _Tab.videos;
              if (_sortedVideos.isEmpty) _sortedVideos = _latest;
            })),
        _HorizontalRow(videos: _latest, onOpen: widget.onOpenVideo),
      ],
      if (_playlists.isNotEmpty) ...[
        _SectionHeader('Playlists',
            onSeeAll: () => setState(() => _tab = _Tab.playlists)),
        _PlaylistShelf(playlists: _playlists, onOpen: _openPlaylist),
      ],
    ];
  }

  List<Widget> _videosContent() {
    final vids = _sortedVideos.isEmpty ? _latest : _sortedVideos;
    return [
      Padding(
        padding: const EdgeInsets.fromLTRB(12, 12, 12, 4),
        child: Row(
          children: [
            for (final s in _Sort.values)
              Padding(
                padding: const EdgeInsets.only(right: 8),
                child: _SortChip(
                  label: s.name[0].toUpperCase() + s.name.substring(1),
                  active: _sort == s,
                  onTap: () => _setSort(s),
                ),
              ),
          ],
        ),
      ),
      for (final v in vids) LibraryVideoRow(video: v, onTap: widget.onOpenVideo),
    ];
  }
}

class _TabBar extends StatelessWidget {
  const _TabBar({required this.tab, required this.onSelect});
  final _Tab tab;
  final ValueChanged<_Tab> onSelect;
  @override
  Widget build(BuildContext context) {
    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      padding: const EdgeInsets.symmetric(horizontal: 8),
      child: Row(
        children: [
          for (final t in _Tab.values)
            _TabButton(
              label: t.name[0].toUpperCase() + t.name.substring(1),
              active: tab == t,
              onTap: () => onSelect(t),
            ),
        ],
      ),
    );
  }
}

class _TabButton extends StatelessWidget {
  const _TabButton(
      {required this.label, required this.active, required this.onTap});
  final String label;
  final bool active;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
        decoration: BoxDecoration(
          border: Border(
            bottom: BorderSide(
              color: active ? Colors.white : Colors.transparent,
              width: 2,
            ),
          ),
        ),
        child: Text(label,
            style: TextStyle(
                fontSize: 15,
                fontWeight: active ? FontWeight.bold : FontWeight.w500,
                color: active
                    ? Colors.white
                    : Theme.of(context).colorScheme.onSurfaceVariant)),
      ),
    );
  }
}

class _SectionHeader extends StatelessWidget {
  const _SectionHeader(this.title, {this.onSeeAll});
  final String title;
  final VoidCallback? onSeeAll;
  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onSeeAll,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 16, 12, 6),
        child: Row(
          children: [
            Text(title,
                style:
                    const TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
            if (onSeeAll != null) ...[
              const SizedBox(width: 2),
              Icon(LucideIcons.chevronRight,
                  size: 20,
                  color: Theme.of(context).colorScheme.onSurfaceVariant),
            ],
          ],
        ),
      ),
    );
  }
}

class _SortChip extends StatelessWidget {
  const _SortChip(
      {required this.label, required this.active, required this.onTap});
  final String label;
  final bool active;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(8),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
        decoration: BoxDecoration(
          color: active ? const Color(0xFFF1F1F1) : const Color(0xFF272727),
          borderRadius: BorderRadius.circular(8),
        ),
        child: Text(label,
            style: TextStyle(
                color: active ? Colors.black : Colors.white,
                fontWeight: FontWeight.w600,
                fontSize: 13)),
      ),
    );
  }
}

/// The featured video at the top of the Home tab. Wide: a medium thumbnail with
/// the title/meta beside it (YouTube's channel-spotlight layout). Narrow: stacked.
class _FeaturedVideo extends StatelessWidget {
  const _FeaturedVideo(
      {required this.video, required this.onTap, this.description = ''});
  final UiVideo video;
  final String description;
  final void Function(String) onTap;

  Widget _thumb(double radius) => ClipRRect(
        borderRadius: BorderRadius.circular(radius),
        child: Stack(
          alignment: Alignment.bottomRight,
          children: [
            AspectRatio(
              aspectRatio: 16 / 9,
              child: video.thumbnailUrl.isEmpty
                  ? const ColoredBox(color: Color(0xFF1A1A1A))
                  : CachedNetworkImage(
                      imageUrl: video.thumbnailUrl, fit: BoxFit.cover),
            ),
            if (video.lengthSeconds > 0)
              Padding(
                padding: const EdgeInsets.all(8),
                child: Container(
                  padding:
                      const EdgeInsets.symmetric(horizontal: 4, vertical: 1),
                  decoration: BoxDecoration(
                      color: Colors.black.withValues(alpha: 0.8),
                      borderRadius: BorderRadius.circular(4)),
                  child: Text(Media.durationLabel(video.lengthSeconds),
                      style:
                          const TextStyle(color: Colors.white, fontSize: 11)),
                ),
              ),
          ],
        ),
      );

  @override
  Widget build(BuildContext context) {
    final muted = Theme.of(context).colorScheme.onSurfaceVariant;
    return LayoutBuilder(
      builder: (context, constraints) {
        if (constraints.maxWidth >= 700) {
          final half = constraints.maxWidth * 0.5;
          final thumbW = half > 500 ? 500.0 : half;
          return InkWell(
            onTap: () => onTap(video.videoId),
            child: Padding(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  SizedBox(width: thumbW, child: _thumb(12)),
                  const SizedBox(width: 16),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(video.title,
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                                fontSize: 18, fontWeight: FontWeight.w600)),
                        if (video.meta.isNotEmpty)
                          Padding(
                            padding: const EdgeInsets.only(top: 6),
                            child: Text(video.meta,
                                style: TextStyle(fontSize: 13, color: muted)),
                          ),
                        if (description.isNotEmpty)
                          Padding(
                            padding: const EdgeInsets.only(top: 10),
                            child: Text(description,
                                maxLines: 3,
                                overflow: TextOverflow.ellipsis,
                                style: TextStyle(
                                    fontSize: 13, height: 1.4, color: muted)),
                          ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          );
        }
        // Narrow (phone): full-width stacked.
        return InkWell(
          onTap: () => onTap(video.videoId),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              _thumb(0),
              Padding(
                padding: const EdgeInsets.fromLTRB(12, 10, 12, 4),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(video.title,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                            fontSize: 15, fontWeight: FontWeight.w600)),
                    if (video.meta.isNotEmpty)
                      Padding(
                        padding: const EdgeInsets.only(top: 2),
                        child: Text(video.meta,
                            style: TextStyle(fontSize: 12, color: muted)),
                      ),
                  ],
                ),
              ),
            ],
          ),
        );
      },
    );
  }
}

// Shelf card metrics: bigger than before (~4/row), 16:9 thumb + 2-line title + meta.
const double _shelfCardW = 280;
const double _shelfThumbH = _shelfCardW * 9 / 16; // 157.5
const double _shelfRowH = _shelfThumbH + 74; // + title(2) + meta

/// A horizontal scrollable shelf of the creator's videos, with left/right arrow
/// buttons on non-touch (web/desktop) — YouTube-style.
class _HorizontalRow extends StatefulWidget {
  const _HorizontalRow({required this.videos, required this.onOpen});
  final List<UiVideo> videos;
  final void Function(String) onOpen;
  @override
  State<_HorizontalRow> createState() => _HorizontalRowState();
}

class _HorizontalRowState extends State<_HorizontalRow> {
  final ScrollController controller = ScrollController();

  @override
  void dispose() {
    controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final videos = widget.videos;
    final row = SizedBox(
      height: _shelfRowH,
      child: ListView.separated(
        controller: controller,
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: 16),
        itemCount: videos.length,
        separatorBuilder: (_, __) => const SizedBox(width: 12),
        itemBuilder: (context, i) => _ShelfCard(
            video: videos[i], onTap: () => widget.onOpen(videos[i].videoId)),
      ),
    );
    final desktop = kIsWeb ||
        defaultTargetPlatform == TargetPlatform.linux ||
        defaultTargetPlatform == TargetPlatform.macOS ||
        defaultTargetPlatform == TargetPlatform.windows;
    if (!desktop) return row;
    void scrollBy(int dir) {
      if (!controller.hasClients) return;
      final target = (controller.offset + dir * (_shelfCardW * 2))
          .clamp(0.0, controller.position.maxScrollExtent);
      controller.animateTo(target,
          duration: const Duration(milliseconds: 320), curve: Curves.easeOut);
    }

    return Stack(
      children: [
        row,
        // Arrows vertically centred on the thumbnail band.
        Positioned(
          top: 0,
          bottom: _shelfRowH - _shelfThumbH,
          left: 8,
          child: Center(child: _Arrow(LucideIcons.chevronLeft, () => scrollBy(-1))),
        ),
        Positioned(
          top: 0,
          bottom: _shelfRowH - _shelfThumbH,
          right: 8,
          child: Center(child: _Arrow(LucideIcons.chevronRight, () => scrollBy(1))),
        ),
      ],
    );
  }
}

class _Arrow extends StatelessWidget {
  const _Arrow(this.icon, this.onTap);
  final IconData icon;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) {
    return Material(
      color: Colors.black.withValues(alpha: 0.6),
      shape: const CircleBorder(),
      child: InkWell(
        customBorder: const CircleBorder(),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(9),
          child: Icon(icon, color: Colors.white, size: 22),
        ),
      ),
    );
  }
}

class _ShelfCard extends StatelessWidget {
  const _ShelfCard({required this.video, required this.onTap});
  final UiVideo video;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) {
    final muted = Theme.of(context).colorScheme.onSurfaceVariant;
    final badge =
        video.liveNow ? 'LIVE' : Media.durationLabel(video.lengthSeconds);
    return InkWell(
      onTap: onTap,
      child: SizedBox(
        width: _shelfCardW,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            ClipRRect(
              borderRadius: BorderRadius.circular(10),
              child: Stack(
                alignment: Alignment.bottomRight,
                children: [
                  AspectRatio(
                    aspectRatio: 16 / 9,
                    child: video.thumbnailUrl.isEmpty
                        ? const ColoredBox(color: Color(0xFF1A1A1A))
                        : CachedNetworkImage(
                            imageUrl: video.thumbnailUrl,
                            fit: BoxFit.cover,
                            memCacheWidth: 560),
                  ),
                  if (badge.isNotEmpty)
                    Padding(
                      padding: const EdgeInsets.all(6),
                      child: Container(
                        padding: const EdgeInsets.symmetric(
                            horizontal: 4, vertical: 1),
                        decoration: BoxDecoration(
                            color: Colors.black.withValues(alpha: 0.8),
                            borderRadius: BorderRadius.circular(4)),
                        child: Text(badge,
                            style: const TextStyle(
                                color: Colors.white, fontSize: 11)),
                      ),
                    ),
                ],
              ),
            ),
            const SizedBox(height: 8),
            Text(video.title,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style:
                    const TextStyle(fontSize: 13, fontWeight: FontWeight.w600)),
            if (video.meta.isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(top: 2),
                child: Text(video.meta,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(fontSize: 12, color: muted)),
              ),
          ],
        ),
      ),
    );
  }
}

/// Horizontal shelf of playlist cover cards (channel Home).
class _PlaylistShelf extends StatelessWidget {
  const _PlaylistShelf({required this.playlists, required this.onOpen});
  final List<ChannelPlaylist> playlists;
  final void Function(ChannelPlaylist) onOpen;
  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: 172,
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: 12),
        itemCount: playlists.length,
        separatorBuilder: (_, __) => const SizedBox(width: 10),
        itemBuilder: (context, i) {
          final p = playlists[i];
          return InkWell(
            onTap: () => onOpen(p),
            child: SizedBox(
              width: 210,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  _PlaylistThumb(playlist: p),
                  const SizedBox(height: 6),
                  Text(p.title,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                          fontSize: 12, fontWeight: FontWeight.w600)),
                ],
              ),
            ),
          );
        },
      ),
    );
  }
}

/// Vertical playlist row (Playlists tab).
class _PlaylistRow extends StatelessWidget {
  const _PlaylistRow({required this.playlist, required this.onTap});
  final ChannelPlaylist playlist;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) {
    final muted = Theme.of(context).colorScheme.onSurfaceVariant;
    return InkWell(
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            SizedBox(width: 160, child: _PlaylistThumb(playlist: playlist)),
            const SizedBox(width: 10),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(playlist.title,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                          fontSize: 14, fontWeight: FontWeight.w600)),
                  const SizedBox(height: 4),
                  Text('${playlist.videoCount} videos',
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

class _PlaylistThumb extends StatelessWidget {
  const _PlaylistThumb({required this.playlist});
  final ChannelPlaylist playlist;
  @override
  Widget build(BuildContext context) {
    return ClipRRect(
      borderRadius: BorderRadius.circular(10),
      child: AspectRatio(
        aspectRatio: 16 / 9,
        child: Stack(
          fit: StackFit.expand,
          children: [
            playlist.thumbnail.isEmpty
                ? const ColoredBox(color: Color(0xFF1A1A1A))
                : CachedNetworkImage(
                    imageUrl: Media.imageProxy(playlist.thumbnail),
                    fit: BoxFit.cover,
                    memCacheWidth: 480,
                    errorWidget: (_, __, ___) =>
                        const ColoredBox(color: Color(0xFF1A1A1A))),
            Positioned(
              right: 0,
              top: 0,
              bottom: 0,
              child: Container(
                width: 56,
                color: Colors.black.withValues(alpha: 0.55),
                alignment: Alignment.center,
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Icon(LucideIcons.listVideo,
                        color: Colors.white, size: 18),
                    const SizedBox(height: 2),
                    Text('${playlist.videoCount}',
                        style:
                            const TextStyle(color: Colors.white, fontSize: 11)),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _ChannelHeader extends StatefulWidget {
  const _ChannelHeader({
    required this.info,
    required this.subscribed,
    required this.notifyLevel,
    required this.onToggle,
    required this.onSetNotifyLevel,
  });
  final ChannelInfo? info;
  final bool subscribed;
  final String notifyLevel;
  final VoidCallback onToggle;
  final void Function(String) onSetNotifyLevel;
  @override
  State<_ChannelHeader> createState() => _ChannelHeaderState();
}

class _ChannelHeaderState extends State<_ChannelHeader> {
  bool _descExpanded = false;

  @override
  Widget build(BuildContext context) {
    final info = widget.info;
    if (info == null) return const SizedBox.shrink();
    final banner =
        info.authorBanners.isNotEmpty ? info.authorBanners.first.url : '';
    final avatar =
        info.authorThumbnails.isNotEmpty ? info.authorThumbnails.last.url : '';
    final muted = Theme.of(context).colorScheme.onSurfaceVariant;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (banner.isNotEmpty)
          // React: inset (px-6 pt-4), rounded-2xl, aspect 6:1.
          Padding(
            padding: const EdgeInsets.fromLTRB(24, 16, 24, 0),
            child: ClipRRect(
              borderRadius: BorderRadius.circular(16),
              child: AspectRatio(
                aspectRatio: 6 / 1,
                child: CachedNetworkImage(
                  imageUrl: Media.imageProxy(banner),
                  fit: BoxFit.cover,
                  errorWidget: (_, __, ___) =>
                      const ColoredBox(color: Color(0xFF1A1A1A)),
                ),
              ),
            ),
          ),
        Padding(
          padding: const EdgeInsets.fromLTRB(24, 16, 24, 14),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.center,
            children: [
              ClipOval(
                child: Container(
                  width: 96,
                  height: 96,
                  color: const Color(0xFF272727),
                  child: avatar.isEmpty
                      ? const Icon(LucideIcons.user, color: Color(0xFFAAAAAA))
                      : CachedNetworkImage(
                          imageUrl: Media.imageProxy(avatar),
                          fit: BoxFit.cover,
                          memCacheWidth: 200,
                          errorWidget: (_, __, ___) => const Icon(
                              LucideIcons.user,
                              color: Color(0xFFAAAAAA))),
                ),
              ),
              const SizedBox(width: 16),
              // Name + subs + description (React puts these beside the avatar).
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Row(
                      children: [
                        Flexible(
                          child: Text(info.author,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(
                                  fontSize: 24, fontWeight: FontWeight.bold)),
                        ),
                        if (info.authorVerified) ...[
                          const SizedBox(width: 6),
                          Icon(LucideIcons.circleCheck, size: 16, color: muted),
                        ],
                      ],
                    ),
                    if (info.subCount > 0)
                      Padding(
                        padding: const EdgeInsets.only(top: 2),
                        child: Text('${Media.compact(info.subCount)} subscribers',
                            style: TextStyle(fontSize: 13, color: muted)),
                      ),
                    if (info.description.isNotEmpty)
                      Padding(
                        padding: const EdgeInsets.only(top: 6),
                        child: GestureDetector(
                          onTap: () =>
                              setState(() => _descExpanded = !_descExpanded),
                          child: Text(info.description,
                              maxLines: _descExpanded ? null : 2,
                              overflow: _descExpanded
                                  ? TextOverflow.visible
                                  : TextOverflow.ellipsis,
                              style: TextStyle(fontSize: 13, color: muted)),
                        ),
                      ),
                  ],
                ),
              ),
              const SizedBox(width: 16),
              // Same subscribe pill as the watch page (with the notify dropdown).
              SubscribeButton(
                subscribed: widget.subscribed,
                notifyLevel: widget.notifyLevel,
                onSubscribe: widget.onToggle,
                onSetNotifyLevel: widget.onSetNotifyLevel,
                onUnsubscribe: widget.onToggle,
              ),
            ],
          ),
        ),
      ],
    );
  }
}
