import 'package:flutter/widgets.dart';

/// Abstracts the underlying video engine so the shared controls and
/// [PlaybackController] behave identically across platforms:
/// - **ExoPlayer** (better_player_plus) on Android phone/TV — native adaptive
///   DASH + fast seeking.
/// - **media_kit / libmpv** on Linux/Plasma/desktop.
///
/// The controls talk only to this interface, so the player looks and behaves the
/// same regardless of which engine is underneath.
abstract class PlayerBackend {
  /// True when the engine consumes a full adaptive DASH manifest (ExoPlayer);
  /// false when it needs an explicit video + audio stream pair (media_kit).
  bool get usesManifest;

  /// Load [videoUrl] and begin playback, resuming at [start]. [audioUrl] is the
  /// separate audio stream for pair-based backends (ignored by manifest ones).
  /// [title]/[author]/[imageUrl] populate the system media notification.
  Future<void> open(String videoUrl,
      {String? audioUrl,
      Duration start = Duration.zero,
      String? title,
      String? author,
      String? imageUrl});

  Future<void> play();
  Future<void> pause();
  Future<void> seekTo(Duration position);

  /// Volume as a 0–100 percentage (matches the app's existing controls).
  Future<void> setVolume(double percent);
  Future<void> setRate(double rate);
  Future<void> dispose();

  Duration get position;
  Duration get duration;
  bool get isPlaying;
  bool get isBuffering;
  double get volume; // 0..100
  Size get videoSize;

  Stream<Duration> get positionStream;
  Stream<Duration> get durationStream;
  Stream<bool> get playingStream;
  Stream<bool> get bufferingStream;
  Stream<double> get volumeStream; // 0..100

  /// Enter Picture-in-Picture where the engine supports it in-process (web uses
  /// the browser PiP API). No-op by default — Android uses the system PiP via
  /// simple_pip separately.
  Future<void> enterPictureInPicture() async {}

  /// The video render surface for this engine (no built-in controls).
  Widget buildVideo({BoxFit fit = BoxFit.contain});
}
