import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../core/providers.dart';
import '../data/repository.dart';
import '../data/ui_video.dart';
import 'backend_factory.dart';
import 'package:wakelock_plus/wakelock_plus.dart';

import 'player_backend.dart';
import 'quality.dart';
import 'sponsorblock.dart';
import 'web_fullscreen.dart';

/// Where the shared player surface is currently shown.
enum PlayerMode { hidden, full, mini }

/// The video the shared player is bound to. Ported from the Kotlin `NowPlaying`.
class NowPlaying {
  final String videoId;
  final String title;
  final String author;
  final String authorId;
  final String url;
  final String? audioUrl;
  final String? mimeType;
  final String thumbnailUrl;
  const NowPlaying({
    required this.videoId,
    required this.title,
    required this.author,
    required this.authorId,
    required this.url,
    this.audioUrl,
    required this.mimeType,
    required this.thumbnailUrl,
  });
}

/// Picks the best playback engine for the platform: ExoPlayer (better_player)
/// App-scoped owner of the single playback session. Delegates the actual
/// decoding/seeking to a platform-selected [PlayerBackend] so the shared
/// controls behave identically everywhere.
class PlaybackController {
  PlaybackController(this._repository, this._ref) {
    _startProgressLoop();
    // Persistent position watcher for SponsorBlock auto-skip.
    _positionSub = backend.positionStream.listen(_onPositionForSponsor);
    // Keep the screen awake while a video is actually playing (Android/desktop/
    // web) so the device doesn't sleep mid-watch; released on pause/stop.
    _playingSub = backend.playingStream.listen((playing) {
      WakelockPlus.toggle(enable: playing);
    });
  }

  final Repository _repository;
  final Ref _ref;
  bool _autoplaySeeded = false;

  /// The active engine. The watch/mini surfaces render [backend.buildVideo] and
  /// the controls drive it through the [PlayerBackend] interface.
  final PlayerBackend backend = createPlayerBackend();

  final ValueNotifier<NowPlaying?> current = ValueNotifier(null);
  final ValueNotifier<PlayerMode> mode = ValueNotifier(PlayerMode.hidden);
  final ValueNotifier<bool> inPip = ValueNotifier(false);
  final ValueNotifier<bool> autoplay = ValueNotifier(true);
  final ValueNotifier<bool> fullscreen = ValueNotifier(false);
  final ValueNotifier<String?> prevVideoId = ValueNotifier(null);

  Timer? _progressTimer;
  final List<String> _navStack = [];
  int _navIdx = -1;

  // ── SponsorBlock ──────────────────────────────────────────────────────────
  final SponsorBlockService _sponsorBlock = SponsorBlockService();
  StreamSubscription<Duration>? _positionSub;
  StreamSubscription<bool>? _playingSub;
  List<SponsorSegment> _sponsorSegments = const [];
  SponsorSegment? _lastSkipped;

  void setAutoplay(bool on) => autoplay.value = on;
  void setPip(bool value) => inPip.value = value;

  /// Enter/exit fullscreen: rotate to landscape + immersive while on, restore
  /// on exit. The watch screen watches [fullscreen] to expand the player.
  void setFullscreen(bool on) {
    if (fullscreen.value == on) return;
    fullscreen.value = on;
    if (kIsWeb) {
      // Browser fullscreen; the fullscreen notifier expands the Flutter player.
      setDocumentFullscreen(on);
      return;
    }
    if (on) {
      SystemChrome.setPreferredOrientations(
          [DeviceOrientation.landscapeLeft, DeviceOrientation.landscapeRight]);
      SystemChrome.setEnabledSystemUIMode(SystemUiMode.immersiveSticky);
    } else {
      SystemChrome.setPreferredOrientations(DeviceOrientation.values);
      SystemChrome.setEnabledSystemUIMode(SystemUiMode.edgeToEdge);
    }
  }

  void toggleFullscreen() => setFullscreen(!fullscreen.value);

  void recordNav(String videoId) {
    String? at(int i) => (i >= 0 && i < _navStack.length) ? _navStack[i] : null;
    if (videoId == at(_navIdx)) {
      // re-shown current; no change
    } else if (videoId == at(_navIdx - 1)) {
      _navIdx--;
    } else if (videoId == at(_navIdx + 1)) {
      _navIdx++;
    } else {
      while (_navStack.length - 1 > _navIdx) {
        _navStack.removeLast();
      }
      _navStack.add(videoId);
      _navIdx = _navStack.length - 1;
    }
    prevVideoId.value = at(_navIdx - 1);
  }

  /// Start (or restart) playback of [item], resuming at [startPosition]. The
  /// source depends on the engine: ExoPlayer gets the full adaptive DASH
  /// manifest (ABR + native seek); media_kit gets a seekable direct video+audio
  /// pair (its DASH demuxer can't byte-range seek).
  Future<void> play(NowPlaying item, Duration startPosition) async {
    current.value = item;
    mode.value = PlayerMode.full;

    // Fetch SponsorBlock segments in parallel with the stream — never awaited, so
    // it can't delay playback (fail-open if it's slow/unreachable).
    _sponsorSegments = const [];
    _lastSkipped = null;
    unawaited(_loadSponsorSegments(item.videoId));

    final settings = _ref.read(settingsProvider.notifier);
    // Seed the autoplay toggle from the profile's default once per session; the
    // user's in-session toggle then wins.
    if (!_autoplaySeeded) {
      _autoplaySeeded = true;
      autoplay.value = settings.boolOr('autoplayNext', true);
    }

    // A pre-resolved source plays directly as a single stream — no manifest.
    if (item.url.isNotEmpty) {
      await backend.open(item.url,
          audioUrl: item.audioUrl,
          start: startPosition,
          title: item.title,
          author: item.author,
          imageUrl: item.thumbnailUrl);
    } else if (backend.usesManifest) {
      // `defaultQuality` pins a single rep on open (else the full ABR manifest).
      final h = int.tryParse(settings.strOr('defaultQuality', 'auto')) ?? 0;
      final url = h > 0
          ? Media.absolute('/api/dash/${item.videoId}?height=$h')
          : Media.absolute('/api/dash/${item.videoId}');
      await backend.open(url,
          start: startPosition,
          title: item.title,
          author: item.author,
          imageUrl: item.thumbnailUrl);
    } else {
      final src = await _repository.startSource(item.videoId);
      await backend.open(src.video,
          audioUrl: src.audio,
          start: startPosition,
          title: item.title,
          author: item.author,
          imageUrl: item.thumbnailUrl);
    }

    // Apply the profile's default playback speed once the source is open.
    final rate = double.tryParse(settings.strOr('defaultSpeed', '1')) ?? 1.0;
    if (rate != 1.0) await backend.setRate(rate);
  }

  /// Switch quality, keeping the current position.
  Future<void> switchQuality(PlaybackOption option) async {
    final c = current.value;
    if (c == null) return;
    final id = c.videoId;
    final pos = backend.position;
    if (backend.usesManifest) {
      final url = option.height > 0
          ? Media.absolute('/api/dash/$id?height=${option.height}')
          : Media.absolute('/api/dash/$id');
      await backend.open(url,
          start: pos,
          title: c.title,
          author: c.author,
          imageUrl: c.thumbnailUrl);
    } else {
      final src = await _repository.resolveSource(id, option);
      if (src != null) {
        await backend.open(src.video,
            audioUrl: src.audio,
            start: pos,
            title: c.title,
            author: c.author,
            imageUrl: c.thumbnailUrl);
      }
    }
  }

  /// Re-point at a specific URL (e.g. a live HLS stream) keeping position.
  Future<void> switchSourceUrl(String videoUrl, {String? audioUrl}) async {
    final c = current.value;
    await backend.open(videoUrl,
        audioUrl: audioUrl,
        start: backend.position,
        title: c?.title,
        author: c?.author,
        imageUrl: c?.thumbnailUrl);
  }

  /// Completes once playback has actually begun (or times out) — used to hold
  /// the deferred navigation until the watch page can appear already-playing.
  Future<void> awaitReady(
      {Duration timeout = const Duration(seconds: 20)}) async {
    if (backend.isPlaying && backend.position > Duration.zero) return;
    final c = Completer<void>();
    final subs = <StreamSubscription>[];
    void done() {
      if (!c.isCompleted) c.complete();
      for (final s in subs) {
        s.cancel();
      }
    }

    subs.add(backend.positionStream.listen((p) {
      if (p > Duration.zero) done();
    }));
    subs.add(backend.playingStream.listen((playing) {
      if (playing && backend.videoSize.width > 0) done();
    }));
    try {
      await c.future.timeout(timeout);
    } catch (_) {
    } finally {
      for (final s in subs) {
        s.cancel();
      }
    }
  }

  void updateNowPlaying({
    required String videoId,
    required String title,
    required String author,
    required String authorId,
  }) {
    final c = current.value;
    if (c == null || c.videoId != videoId) return;
    current.value = NowPlaying(
      videoId: c.videoId,
      title: title,
      author: author,
      authorId: authorId,
      url: c.url,
      audioUrl: c.audioUrl,
      mimeType: c.mimeType,
      thumbnailUrl: c.thumbnailUrl,
    );
  }

  bool isCurrent(String videoId) => current.value?.videoId == videoId;

  void expand() {
    if (current.value != null) mode.value = PlayerMode.full;
  }

  void minimize() {
    if (current.value != null) {
      fullscreen.value = false;
      mode.value = PlayerMode.mini;
    }
  }

  Future<void> close() async {
    await _saveProgress();
    await backend.pause();
    current.value = null;
    fullscreen.value = false;
    mode.value = PlayerMode.hidden;
  }

  void togglePlayPause() =>
      backend.isPlaying ? backend.pause() : backend.play();

  void _startProgressLoop() {
    _progressTimer = Timer.periodic(const Duration(seconds: 10), (_) {
      if (backend.isPlaying) _saveProgress();
    });
  }

  Future<void> _saveProgress() async {
    final id = current.value?.videoId;
    if (id == null) return;
    final pos = backend.position;
    if (pos <= Duration.zero) return;
    final dur = backend.duration;
    await _repository.saveProgress(
      id,
      pos.inMilliseconds / 1000.0,
      dur > Duration.zero ? dur.inMilliseconds / 1000.0 : null,
    );
  }

  // ── SponsorBlock ──────────────────────────────────────────────────────────

  /// Load segments for [videoId] for the categories the user set to
  /// auto-skip. Non-blocking; result is applied only if [videoId] is still
  /// current (guards against a fast video switch).
  Future<void> _loadSponsorSegments(String videoId) async {
    final settings = _ref.read(settingsProvider.notifier);
    if (!settings.boolOr('sponsorblock', true)) return;
    final categories = <String>[];
    void addIf(String key, String category) {
      if (settings.strOr(key, 'auto') == 'auto') categories.add(category);
    }
    addIf('skipSponsors', 'sponsor');
    addIf('skipSelfPromo', 'selfpromo');
    addIf('skipInteraction', 'interaction');
    if (categories.isEmpty) return;

    final segments = await _sponsorBlock.fetch(videoId, categories);
    if (current.value?.videoId == videoId) _sponsorSegments = segments;
  }

  /// Auto-skip: when playback enters a segment, seek to its end. [_lastSkipped]
  /// prevents re-skipping the same segment on subsequent ticks (and if the user
  /// deliberately seeks back into it).
  void _onPositionForSponsor(Duration pos) {
    if (_sponsorSegments.isEmpty) return;
    final t = pos.inMilliseconds / 1000.0;
    for (final s in _sponsorSegments) {
      if (t >= s.start && t < s.end - 0.2) {
        if (identical(_lastSkipped, s)) return;
        _lastSkipped = s;
        backend.seekTo(Duration(milliseconds: (s.end * 1000).round()));
        return;
      }
    }
  }

  void dispose() {
    _progressTimer?.cancel();
    _positionSub?.cancel();
    _playingSub?.cancel();
    WakelockPlus.disable();
    _saveProgress();
    backend.dispose();
    current.dispose();
    mode.dispose();
    inPip.dispose();
    autoplay.dispose();
    fullscreen.dispose();
    prevVideoId.dispose();
  }
}
