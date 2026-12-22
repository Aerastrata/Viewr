import 'dart:async';
import 'dart:js_interop';
import 'dart:ui_web' as ui_web;

import 'package:flutter/widgets.dart';
import 'package:web/web.dart' as web;

import '../player_backend.dart';

// dash.js glue defined in web/index.html: attaches a DASH manifest to a <video>
// via MSE (same technique the React web uses through video.js/VHS) and returns
// the dash.js player so we can reset() it between videos.
@JS('viewrDashAttach')
external JSObject _viewrDashAttach(web.HTMLVideoElement el, String url);

extension type _DashPlayer(JSObject _) implements JSObject {
  external void reset();
}

/// Web [PlayerBackend]: an HTML `<video>` element rendered as a platform view,
/// with dash.js feeding it the backend's `/api/dash` manifest. All control and
/// telemetry go through the standard `<video>` API, so play/pause/seek/volume
/// and the position/duration/state streams behave like the native backends —
/// different engine, same feel.
class WebPlayerBackend implements PlayerBackend {
  WebPlayerBackend() {
    _video = web.HTMLVideoElement()
      ..autoplay = true
      ..controls = false;
    _video.setAttribute('playsinline', 'true');
    _video.style.setProperty('width', '100%');
    _video.style.setProperty('height', '100%');
    _video.style.setProperty('object-fit', 'contain');
    ui_web.platformViewRegistry.registerViewFactory(_viewType, (int _) => _video);
    _wireEvents();
  }

  static int _counter = 0;
  final String _viewType = 'viewr-web-video-${_counter++}';
  late final web.HTMLVideoElement _video;
  _DashPlayer? _dash;
  Duration _pendingStart = Duration.zero;

  final _position = StreamController<Duration>.broadcast();
  final _duration = StreamController<Duration>.broadcast();
  final _playing = StreamController<bool>.broadcast();
  final _buffering = StreamController<bool>.broadcast();
  final _volume = StreamController<double>.broadcast();

  void _on(String type, void Function() fn) =>
      _video.addEventListener(type, ((web.Event _) => fn()).toJS);

  void _wireEvents() {
    _on('timeupdate', () => _position.add(position));
    _on('durationchange', () => _duration.add(duration));
    _on('loadedmetadata', () {
      _duration.add(duration);
      if (_pendingStart > Duration.zero) {
        _video.currentTime = _pendingStart.inMilliseconds / 1000.0;
        _pendingStart = Duration.zero;
      }
    });
    _on('play', () => _playing.add(true));
    _on('pause', () => _playing.add(false));
    _on('waiting', () => _buffering.add(true));
    _on('playing', () => _buffering.add(false));
    _on('canplay', () => _buffering.add(false));
    _on('volumechange', () => _volume.add(volume));
  }

  Duration _dur(num seconds) => (seconds.isNaN || seconds.isInfinite || seconds < 0)
      ? Duration.zero
      : Duration(milliseconds: (seconds * 1000).round());

  @override
  bool get usesManifest => true;

  @override
  Future<void> open(String videoUrl,
      {String? audioUrl,
      Duration start = Duration.zero,
      String? title,
      String? author,
      String? imageUrl}) async {
    _pendingStart = start;
    _dash?.reset();
    _dash = null;
    // DASH manifests go through dash.js/MSE; a direct media URL (a
    // progressive mp4) plays natively via <video>.src.
    final isDash = videoUrl.contains('/api/dash') || videoUrl.endsWith('.mpd');
    if (isDash) {
      _dash = _viewrDashAttach(_video, videoUrl) as _DashPlayer;
    } else {
      _video.src = videoUrl;
      _video.load();
    }
  }

  @override
  Future<void> play() async {
    try {
      await _video.play().toDart;
    } catch (_) {
      // Autoplay-with-sound may be blocked until a user gesture. Retry muted so
      // the video still starts; the user can unmute from the controls.
      try {
        _video.muted = true;
        await _video.play().toDart;
      } catch (_) {}
    }
  }

  @override
  Future<void> enterPictureInPicture() async {
    try {
      await _video.requestPictureInPicture().toDart;
    } catch (_) {/* PiP unsupported or blocked */}
  }

  @override
  Future<void> pause() async => _video.pause();

  @override
  Future<void> seekTo(Duration position) async =>
      _video.currentTime = position.inMilliseconds / 1000.0;

  @override
  Future<void> setVolume(double percent) async =>
      _video.volume = (percent / 100).clamp(0.0, 1.0);

  @override
  Future<void> setRate(double rate) async => _video.playbackRate = rate;

  @override
  Future<void> dispose() async {
    _dash?.reset();
    _video.pause();
    unawaited(_position.close());
    unawaited(_duration.close());
    unawaited(_playing.close());
    unawaited(_buffering.close());
    unawaited(_volume.close());
  }

  @override
  Duration get position => _dur(_video.currentTime);
  @override
  Duration get duration => _dur(_video.duration);
  @override
  bool get isPlaying => !_video.paused;
  @override
  bool get isBuffering => _video.readyState < 3; // < HAVE_FUTURE_DATA
  @override
  double get volume => _video.volume * 100;
  @override
  Size get videoSize => Size(_video.videoWidth.toDouble(), _video.videoHeight.toDouble());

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
  Widget buildVideo({BoxFit fit = BoxFit.contain}) => HtmlElementView(viewType: _viewType);
}
