import 'dart:async';

import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:simple_pip_mode/simple_pip.dart';

import '../../../core/theme.dart';
import '../../../playback/playback_controller.dart';
import '../../../playback/player_backend.dart';
import '../../../playback/quality.dart';

/// The watch player: the platform's [PlayerBackend] video surface (ExoPlayer on
/// Android, media_kit elsewhere) with Viewr's own controls overlaid — rounded
/// corners, a raised accent-blue seek bar, top bar (minimize / autoplay /
/// quality / volume / settings), centre prev·play·next, and 10s double-tap.
class ViewrPlayer extends StatefulWidget {
  const ViewrPlayer({
    super.key,
    required this.playback,
    required this.qualityOptions,
    required this.onMinimize,
    required this.onSelectQuality,
    this.onNext,
    this.onPrev,
    this.fullscreen = false,
  });

  final PlaybackController playback;
  final List<PlaybackOption> qualityOptions;
  final VoidCallback onMinimize;
  final Future<void> Function(PlaybackOption) onSelectQuality;
  final VoidCallback? onNext;
  final VoidCallback? onPrev;
  final bool fullscreen;

  @override
  State<ViewrPlayer> createState() => _ViewrPlayerState();
}

class _ViewrPlayerState extends State<ViewrPlayer> {
  bool _visible = true;
  Timer? _hideTimer;
  StreamSubscription<bool>? _playSub;
  bool _playing = false;

  PlayerBackend get _b => widget.playback.backend;

  @override
  void initState() {
    super.initState();
    _playing = _b.isPlaying;
    // While playing, controls auto-hide after 4s of no interaction. While
    // paused, they stay on.
    _playSub = _b.playingStream.listen((playing) {
      _playing = playing;
      if (playing) {
        _scheduleHide();
      } else {
        _hideTimer?.cancel();
        if (mounted && !_visible) setState(() => _visible = true);
      }
    });
    if (_playing) _scheduleHide();
  }

  @override
  void dispose() {
    _hideTimer?.cancel();
    _playSub?.cancel();
    super.dispose();
  }

  // (Re)start the 4s auto-hide countdown — only while playing.
  void _scheduleHide() {
    _hideTimer?.cancel();
    if (!_playing) return;
    _hideTimer = Timer(const Duration(seconds: 4), () {
      if (mounted) setState(() => _visible = false);
    });
  }

  // Desktop: a mouse move/shake reveals the controls and resets the countdown.
  void _wake() {
    if (!_visible) setState(() => _visible = true);
    _scheduleHide();
  }

  void _toggle() {
    // Paused → controls are always on (tap can't hide them).
    if (!_playing) {
      if (!_visible) setState(() => _visible = true);
      return;
    }
    setState(() => _visible = !_visible);
    if (_visible) _scheduleHide();
  }

  Future<void> _skip(int seconds) async {
    final target = _b.position + Duration(seconds: seconds);
    final dur = _b.duration;
    final clamped = target < Duration.zero
        ? Duration.zero
        : (dur > Duration.zero && target > dur ? dur : target);
    await _b.seekTo(clamped);
  }

  @override
  Widget build(BuildContext context) {
    // Clip ONLY the video, so the controls (esp. the seek bar near the bottom
    // edge) are never clipped by the rounded corners. Slightly less rounding in
    // fullscreen.
    final radius = widget.fullscreen ? 12.0 : 16.0;
    return MouseRegion(
      onHover: (_) => _wake(),
      child: Stack(
      fit: StackFit.expand,
      children: [
        ClipRRect(
          borderRadius: BorderRadius.circular(radius),
          child: ColoredBox(
            color: Colors.black,
            child: Center(child: _b.buildVideo(fit: BoxFit.contain)),
          ),
        ),
        // Gesture layer (ALWAYS active, below the buttons): single-tap toggles
        // the controls, double-tap either half skips ±10s. Buttons sit above
        // this and capture their own taps; the scrim ignores pointers so empty
        // areas fall through to here.
        Positioned.fill(
          child: Row(
            children: [
              Expanded(
                child: GestureDetector(
                  behavior: HitTestBehavior.opaque,
                  onTap: _toggle,
                  onDoubleTap: () => _skip(-10),
                ),
              ),
              Expanded(
                child: GestureDetector(
                  behavior: HitTestBehavior.opaque,
                  onTap: _toggle,
                  onDoubleTap: () => _skip(10),
                ),
              ),
            ],
          ),
        ),
        if (_visible) IgnorePointer(child: _scrim()),
        if (_visible) ..._controlWidgets(context),
      ],
      ),
    );
  }

  Widget _scrim() => const DecoratedBox(
        decoration: BoxDecoration(
          gradient: LinearGradient(
            begin: Alignment.topCenter,
            end: Alignment.bottomCenter,
            colors: [
              Color(0x73000000),
              Colors.transparent,
              Colors.transparent,
              Color(0x8C000000),
            ],
            stops: [0.0, 0.25, 0.65, 1.0],
          ),
        ),
      );

  List<Widget> _controlWidgets(BuildContext context) => [
        Positioned(
          top: 4,
          left: 8,
          right: 8,
          child: _TopBar(
            playback: widget.playback,
            qualityOptions: widget.qualityOptions,
            onMinimize: widget.onMinimize,
            onSelectQuality: widget.onSelectQuality,
          ),
        ),
        Align(
          alignment: Alignment.center,
          child: _CenterControls(
            playback: widget.playback,
            onNext: widget.onNext,
            onPrev: widget.onPrev,
            fullscreen: widget.fullscreen,
          ),
        ),
        // Bottom: time · PiP · fullscreen, with the progress bar tight beneath
        // (matches the Kotlin layout — one grouped column, no gap).
        Positioned(
          left: 0,
          right: 0,
          bottom: 6,
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 14),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                _BottomBar(playback: widget.playback),
                const SizedBox(height: 2),
                _ProgressBar(backend: _b),
              ],
            ),
          ),
        ),
      ];
}

// ── Progress bar ─────────────────────────────────────────────────────────────

/// Thin custom progress bar (played = accent, rest = white24) with a small
/// handle; tap to seek, drag to scrub. Matches the Kotlin bar — tighter than a
/// Material Slider and no chunky thumb/overlay.
class _ProgressBar extends StatefulWidget {
  const _ProgressBar({required this.backend});
  final PlayerBackend backend;

  @override
  State<_ProgressBar> createState() => _ProgressBarState();
}

class _ProgressBarState extends State<_ProgressBar> {
  double? _dragFrac;
  bool _scrubbing = false;

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<Duration>(
      stream: widget.backend.positionStream,
      builder: (context, snap) {
        final total = widget.backend.duration.inMilliseconds.toDouble();
        final pos = (snap.data ?? widget.backend.position).inMilliseconds
            .toDouble();
        final playFrac = total > 0 ? (pos / total).clamp(0.0, 1.0) : 0.0;
        final frac = _dragFrac ?? playFrac;
        return LayoutBuilder(builder: (context, c) {
          final w = c.maxWidth;
          void update(double dx) =>
              setState(() => _dragFrac = (dx / w).clamp(0.0, 1.0));
          void commit() {
            if (_dragFrac != null && total > 0) {
              widget.backend
                  .seekTo(Duration(milliseconds: (_dragFrac! * total).round()));
            }
            setState(() {
              _dragFrac = null;
              _scrubbing = false;
            });
          }

          final h = _scrubbing ? 5.0 : 3.0;
          final playedW = w * frac;
          return GestureDetector(
            behavior: HitTestBehavior.opaque,
            onTapDown: (d) {
              if (total > 0) {
                final f = (d.localPosition.dx / w).clamp(0.0, 1.0);
                widget.backend
                    .seekTo(Duration(milliseconds: (f * total).round()));
              }
            },
            onHorizontalDragStart: (d) {
              setState(() => _scrubbing = true);
              update(d.localPosition.dx);
            },
            onHorizontalDragUpdate: (d) => update(d.localPosition.dx),
            onHorizontalDragEnd: (_) => commit(),
            onHorizontalDragCancel: () =>
                setState(() => _dragFrac = null),
            child: SizedBox(
              height: 20,
              width: w,
              child: Stack(
                children: [
                  Positioned(
                    left: 0,
                    right: 0,
                    top: (20 - h) / 2,
                    height: h,
                    child: DecoratedBox(
                      decoration: BoxDecoration(
                          color: Colors.white24,
                          borderRadius: BorderRadius.circular(3)),
                    ),
                  ),
                  Positioned(
                    left: 0,
                    width: playedW,
                    top: (20 - h) / 2,
                    height: h,
                    child: DecoratedBox(
                      decoration: BoxDecoration(
                          color: ViewrColors.accent,
                          borderRadius: BorderRadius.circular(3)),
                    ),
                  ),
                  Positioned(
                    left: (playedW - 6).clamp(0.0, w - 12),
                    top: 4,
                    width: 12,
                    height: 12,
                    child: const DecoratedBox(
                      decoration: BoxDecoration(
                          color: ViewrColors.accent, shape: BoxShape.circle),
                    ),
                  ),
                ],
              ),
            ),
          );
        });
      },
    );
  }
}

// ── Bottom bar (time · PiP · fullscreen) ─────────────────────────────────────

class _BottomBar extends StatelessWidget {
  const _BottomBar({required this.playback});
  final PlaybackController playback;

  String _fmt(Duration d) {
    final h = d.inHours, m = d.inMinutes % 60, s = d.inSeconds % 60;
    String two(int n) => n.toString().padLeft(2, '0');
    return h > 0 ? '$h:${two(m)}:${two(s)}' : '${two(m)}:${two(s)}';
  }

  @override
  Widget build(BuildContext context) {
    final b = playback.backend;
    return Row(
      children: [
        StreamBuilder<Duration>(
          stream: b.positionStream,
          builder: (context, snap) {
            final pos = snap.data ?? b.position;
            return Text('${_fmt(pos)} / ${_fmt(b.duration)}',
                style: const TextStyle(color: Colors.white, fontSize: 12));
          },
        ),
        const Spacer(),
        _iconBtn(LucideIcons.pictureInPicture2, () async {
          try {
            if (kIsWeb) {
              await playback.backend.enterPictureInPicture();
            } else {
              await SimplePip().enterPipMode();
            }
          } catch (_) {}
        }),
        ValueListenableBuilder<bool>(
          valueListenable: playback.fullscreen,
          builder: (context, fs, _) => _iconBtn(
            fs ? LucideIcons.minimize : LucideIcons.maximize,
            playback.toggleFullscreen,
          ),
        ),
      ],
    );
  }
}

Widget _iconBtn(IconData icon, VoidCallback onTap, {double size = 22}) =>
    IconButton(
      padding: const EdgeInsets.all(6),
      constraints: const BoxConstraints(),
      iconSize: size,
      color: Colors.white,
      icon: Icon(icon),
      onPressed: onTap,
    );

// ── Centre transport (prev · play/pause · next) ──────────────────────────────

class _CenterControls extends StatelessWidget {
  const _CenterControls({
    required this.playback,
    this.onNext,
    this.onPrev,
    this.fullscreen = false,
  });
  final PlaybackController playback;
  final VoidCallback? onNext;
  final VoidCallback? onPrev;
  final bool fullscreen;

  @override
  Widget build(BuildContext context) {
    final b = playback.backend;
    final playSize = fullscreen ? 38.0 : 42.0;
    const skipSize = 26.0;
    const gap = 28.0;
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        _skip(LucideIcons.skipBack, onPrev, skipSize),
        SizedBox(width: gap),
        StreamBuilder<bool>(
          stream: b.bufferingStream,
          initialData: b.isBuffering,
          builder: (context, bufSnap) {
            if (bufSnap.data ?? false) {
              return SizedBox(
                width: playSize,
                height: playSize,
                child: const Padding(
                  padding: EdgeInsets.all(6),
                  child: CircularProgressIndicator(
                      color: Colors.white, strokeWidth: 3),
                ),
              );
            }
            return StreamBuilder<bool>(
              stream: b.playingStream,
              initialData: b.isPlaying,
              builder: (context, snap) {
                final playing = snap.data ?? false;
                return IconButton(
                  iconSize: playSize,
                  color: Colors.white,
                  // Smoothly morph play↔pause with a scale + fade cross-switch.
                  icon: AnimatedSwitcher(
                    duration: const Duration(milliseconds: 220),
                    transitionBuilder: (child, anim) => ScaleTransition(
                      scale: anim,
                      child: FadeTransition(opacity: anim, child: child),
                    ),
                    child: Icon(
                      playing ? LucideIcons.pause : LucideIcons.play,
                      key: ValueKey(playing),
                      size: playSize,
                      color: Colors.white,
                    ),
                  ),
                  onPressed: playback.togglePlayPause,
                );
              },
            );
          },
        ),
        SizedBox(width: gap),
        _skip(LucideIcons.skipForward, onNext, skipSize),
      ],
    );
  }

  Widget _skip(IconData icon, VoidCallback? onPressed, double size) => IconButton(
        iconSize: size,
        color: onPressed != null ? Colors.white : Colors.white38,
        icon: Icon(icon),
        onPressed: onPressed,
      );
}

// ── Top bar ──────────────────────────────────────────────────────────────────

class _TopBar extends StatelessWidget {
  const _TopBar({
    required this.playback,
    required this.qualityOptions,
    required this.onMinimize,
    required this.onSelectQuality,
  });

  final PlaybackController playback;
  final List<PlaybackOption> qualityOptions;
  final VoidCallback onMinimize;
  final Future<void> Function(PlaybackOption) onSelectQuality;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        _iconBtn(LucideIcons.chevronDown, onMinimize),
        const Spacer(),
        _AutoplayToggle(playback: playback),
        if (qualityOptions.isNotEmpty)
          _ResolutionChip(options: qualityOptions, onSelect: onSelectQuality),
        _VolumeButton(backend: playback.backend),
        _iconBtn(LucideIcons.settings, () => _openSpeed(context, playback)),
      ],
    );
  }
}

Future<void> _openSpeed(BuildContext context, PlaybackController playback) async {
  const speeds = [0.25, 0.5, 0.75, 1.0, 1.25, 1.5, 1.75, 2.0];
  final rate = await showModalBottomSheet<double>(
    context: context,
    backgroundColor: ViewrColors.dark.bgCard,
    shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20))),
    builder: (_) => _sheet(
      title: 'Playback speed',
      items: [
        for (final s in speeds)
          _sheetTile(s == 1.0 ? 'Normal' : '${s}x', false,
              () => Navigator.pop(context, s)),
      ],
    ),
  );
  if (rate != null) playback.backend.setRate(rate);
}

class _AutoplayToggle extends StatelessWidget {
  const _AutoplayToggle({required this.playback});
  final PlaybackController playback;

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<bool>(
      valueListenable: playback.autoplay,
      builder: (context, on, _) => Padding(
        padding: const EdgeInsets.symmetric(horizontal: 6),
        child: GestureDetector(
          onTap: () => playback.setAutoplay(!on),
          child: AnimatedContainer(
            duration: const Duration(milliseconds: 150),
            width: 36,
            height: 20,
            padding: const EdgeInsets.all(2),
            alignment: on ? Alignment.centerRight : Alignment.centerLeft,
            decoration: BoxDecoration(
              color: on ? ViewrColors.accent : Colors.white38,
              borderRadius: BorderRadius.circular(10),
            ),
            child: Container(
              width: 16,
              height: 16,
              decoration: const BoxDecoration(
                  color: Colors.white, shape: BoxShape.circle),
            ),
          ),
        ),
      ),
    );
  }
}

class _ResolutionChip extends StatefulWidget {
  const _ResolutionChip({required this.options, required this.onSelect});
  final List<PlaybackOption> options;
  final Future<void> Function(PlaybackOption) onSelect;

  @override
  State<_ResolutionChip> createState() => _ResolutionChipState();
}

class _ResolutionChipState extends State<_ResolutionChip> {
  late PlaybackOption _sel = widget.options.firstWhere(
    (o) => o.label != 'Auto',
    orElse: () => widget.options.first,
  );

  Future<void> _open() async {
    final chosen = await showModalBottomSheet<PlaybackOption>(
      context: context,
      backgroundColor: ViewrColors.dark.bgCard,
      shape: const RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(top: Radius.circular(20))),
      builder: (_) => _sheet(
        title: 'Quality',
        items: [
          for (final o in widget.options)
            _sheetTile(o.label, o == _sel, () => Navigator.pop(context, o)),
        ],
      ),
    );
    if (chosen != null) {
      setState(() => _sel = chosen);
      widget.onSelect(chosen);
    }
  }

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: _open,
      child: Container(
        margin: const EdgeInsets.symmetric(horizontal: 4),
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
        decoration: BoxDecoration(
            color: Colors.white24, borderRadius: BorderRadius.circular(14)),
        child: Text(_sel.label,
            style: const TextStyle(
                color: Colors.white, fontSize: 12, fontWeight: FontWeight.w600)),
      ),
    );
  }
}

class _VolumeButton extends StatefulWidget {
  const _VolumeButton({required this.backend});
  final PlayerBackend backend;

  @override
  State<_VolumeButton> createState() => _VolumeButtonState();
}

class _VolumeButtonState extends State<_VolumeButton> {
  final _overlay = OverlayPortalController();
  final _link = LayerLink();
  double _volume = 100;
  double _lastNonZero = 100;
  StreamSubscription<double>? _sub;

  @override
  void initState() {
    super.initState();
    _volume = widget.backend.volume;
    _sub = widget.backend.volumeStream.listen((v) {
      if (mounted) setState(() => _volume = v);
    });
  }

  @override
  void dispose() {
    _sub?.cancel();
    super.dispose();
  }

  void _onTap() {
    if (_overlay.isShowing) {
      if (_volume > 0) {
        _lastNonZero = _volume;
        widget.backend.setVolume(0);
      } else {
        widget.backend.setVolume(_lastNonZero > 0 ? _lastNonZero : 100);
      }
    } else {
      _overlay.show();
    }
  }

  IconData get _icon => _volume <= 0
      ? LucideIcons.volumeX
      : (_volume < 50 ? LucideIcons.volume1 : LucideIcons.volume2);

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
                        value: _volume.clamp(0, 100),
                        onChanged: (v) => widget.backend.setVolume(v),
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ],
        ),
        child: _iconBtn(_icon, _onTap),
      ),
    );
  }
}

// ── Shared bottom-sheet bits ─────────────────────────────────────────────────

Widget _sheet({required String title, required List<Widget> items}) => SafeArea(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 16, 20, 8),
            child: Align(
                alignment: Alignment.centerLeft,
                child: Text(title,
                    style: const TextStyle(
                        fontWeight: FontWeight.bold, fontSize: 16))),
          ),
          ...items,
        ],
      ),
    );

Widget _sheetTile(String label, bool selected, VoidCallback onTap) => ListTile(
      leading: Icon(selected ? LucideIcons.check : LucideIcons.circle,
          color: selected ? ViewrColors.accent : ViewrColors.dark.textMuted),
      title: Text(label),
      onTap: onTap,
    );
