import 'dart:async';

import 'package:better_player_plus/better_player_plus.dart';
import 'package:flutter/widgets.dart';

import '../../data/session.dart';
import '../player_backend.dart';

/// ExoPlayer-backed engine (Android phone/TV) via better_player_plus. Plays the
/// full adaptive DASH manifest — ExoPlayer handles ABR and fast byte-range
/// seeking natively (which libmpv's DASH demuxer cannot).
///
/// Resume is done by opening at 0 and seeking once initialized, NOT via
/// `startAt`: seek-on-open freezes better_player on these manifests. In-playback
/// seeking is fast, so seek-after-init resumes cleanly.
class BetterPlayerBackend implements PlayerBackend {
  BetterPlayerBackend() {
    _controller = BetterPlayerController(
      const BetterPlayerConfiguration(
        autoPlay: true,
        // Keep playing in the background (audio) instead of pausing on
        // background — the media notification keeps the session alive.
        handleLifecycle: false,
        // We own the controller for the app's lifetime and reuse it across
        // videos/surfaces via setupDataSource. Without this, the FIRST watch
        // screen's BetterPlayer widget disposes our controller on unmount, so
        // every later video fails with "Unknown textureId".
        autoDispose: false,
        fit: BoxFit.contain,
        controlsConfiguration:
            BetterPlayerControlsConfiguration(showControls: false),
      ),
    );
    _controller.addEventsListener(_onEvent);
  }

  late final BetterPlayerController _controller;
  bool _listening = false;
  Duration _pendingSeek = Duration.zero;

  final _position = StreamController<Duration>.broadcast();
  final _duration = StreamController<Duration>.broadcast();
  final _playing = StreamController<bool>.broadcast();
  final _buffering = StreamController<bool>.broadcast();
  final _volume = StreamController<double>.broadcast();

  // The engine's value notifier. Typed as its exported supertype since
  // better_player_plus doesn't export VideoPlayerController itself — we only
  // need `.value` (position/duration/playing/buffering/volume/size) + listeners.
  ValueNotifier<VideoPlayerValue>? get _vpc => _controller.videoPlayerController;

  @override
  bool get usesManifest => true;

  void _onEvent(BetterPlayerEvent e) {
    if (e.betterPlayerEventType == BetterPlayerEventType.initialized) {
      _attach();
      if (_pendingSeek > const Duration(seconds: 3)) {
        _controller.seekTo(_pendingSeek);
      }
      _pendingSeek = Duration.zero;
    }
  }

  void _attach() {
    if (_listening) return;
    final vpc = _vpc;
    if (vpc == null) return;
    _listening = true;
    vpc.addListener(_onValue);
  }

  void _onValue() {
    final v = _vpc?.value;
    if (v == null) return;
    _position.add(v.position);
    final d = v.duration;
    if (d != null) _duration.add(d);
    _playing.add(v.isPlaying);
    _buffering.add(v.isBuffering);
    _volume.add((v.volume * 100).clamp(0, 100).toDouble());
  }

  @override
  Future<void> open(String videoUrl,
      {String? audioUrl,
      Duration start = Duration.zero,
      String? title,
      String? author,
      String? imageUrl}) async {
    _pendingSeek = start;
    final token = session.token;
    final source = BetterPlayerDataSource(
      BetterPlayerDataSourceType.network,
      videoUrl,
      videoFormat: BetterPlayerVideoFormat.dash,
      headers: {
        if (token != null && token.isNotEmpty) 'Authorization': 'Bearer $token',
      },
      // System media notification with play/pause/next transport controls.
      notificationConfiguration: BetterPlayerNotificationConfiguration(
        showNotification: true,
        title: (title == null || title.isEmpty) ? 'Viewr' : title,
        author: author,
        imageUrl: imageUrl,
        activityName: 'MainActivity',
      ),
    );
    await _controller.setupDataSource(source);
  }

  @override
  Future<void> play() => _controller.play();
  @override
  Future<void> pause() => _controller.pause();
  @override
  Future<void> seekTo(Duration position) => _controller.seekTo(position);
  @override
  Future<void> setVolume(double percent) =>
      _controller.setVolume((percent / 100).clamp(0.0, 1.0));
  @override
  Future<void> setRate(double rate) => _controller.setSpeed(rate);

  @override
  Future<void> dispose() async {
    _vpc?.removeListener(_onValue);
    _controller.dispose();
    await _position.close();
    await _duration.close();
    await _playing.close();
    await _buffering.close();
    await _volume.close();
  }

  @override
  Duration get position => _vpc?.value.position ?? Duration.zero;
  @override
  Duration get duration => _vpc?.value.duration ?? Duration.zero;
  @override
  bool get isPlaying => _vpc?.value.isPlaying ?? false;
  @override
  bool get isBuffering => _vpc?.value.isBuffering ?? false;
  @override
  double get volume => ((_vpc?.value.volume ?? 1.0) * 100).clamp(0, 100).toDouble();
  @override
  Size get videoSize => _vpc?.value.size ?? Size.zero;

  @override
  Stream<Duration> get positionStream => _position.stream;
  @override
  Stream<Duration> get durationStream => _duration.stream;
  @override
  Stream<bool> get playingStream => _playing.stream;
  @override
  Stream<bool> get bufferingStream => _buffering.stream;
  @override
  Stream<double> get volumeStream => _volume.stream;

  @override
  Future<void> enterPictureInPicture() async {} // Android uses the system PiP.

  @override
  Widget buildVideo({BoxFit fit = BoxFit.contain}) =>
      BetterPlayer(controller: _controller);
}
