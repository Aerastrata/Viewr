import 'package:flutter/widgets.dart';
import 'package:media_kit/media_kit.dart';
import 'package:media_kit_video/media_kit_video.dart';

import '../../data/session.dart';
import '../player_backend.dart';

/// libmpv-backed engine for Linux/Plasma/desktop. Plays a seekable direct video
/// mp4 + external audio track (a full DASH manifest can't be byte-range seeked
/// by ffmpeg's demuxer). Desktop isn't bandwidth-constrained, so ABR isn't
/// needed here.
class MediaKitBackend implements PlayerBackend {
  MediaKitBackend() {
    controller = VideoController(player);
    final p = player.platform;
    if (p is NativePlayer) {
      p.setProperty('hwdec', 'auto-safe');
      p.setProperty('demuxer-lavf-analyzeduration', '1');
      p.setProperty('demuxer-lavf-probesize', '524288');
      p.setProperty('network-timeout', '10');
    }
  }

  final Player player = Player();
  late final VideoController controller;

  @override
  bool get usesManifest => false;

  Map<String, String> get _authHeaders {
    final token = session.token;
    return {
      if (token != null && token.isNotEmpty) 'Authorization': 'Bearer $token',
    };
  }

  @override
  Future<void> open(String videoUrl,
      {String? audioUrl,
      Duration start = Duration.zero,
      String? title,
      String? author,
      String? imageUrl}) async {
    await player.open(
        Media(videoUrl, httpHeaders: _authHeaders, start: start),
        play: true);
    if (audioUrl != null && audioUrl.isNotEmpty) {
      await player.setAudioTrack(AudioTrack.uri(audioUrl));
    }
  }

  @override
  Future<void> play() => player.play();
  @override
  Future<void> pause() => player.pause();
  @override
  Future<void> seekTo(Duration position) => player.seek(position);
  @override
  Future<void> setVolume(double percent) => player.setVolume(percent);
  @override
  Future<void> setRate(double rate) => player.setRate(rate);
  @override
  Future<void> dispose() => player.dispose();

  @override
  Duration get position => player.state.position;
  @override
  Duration get duration => player.state.duration;
  @override
  bool get isPlaying => player.state.playing;
  @override
  bool get isBuffering => player.state.buffering;
  @override
  double get volume => player.state.volume;
  @override
  Size get videoSize => Size(
      (player.state.width ?? 0).toDouble(), (player.state.height ?? 0).toDouble());

  @override
  Stream<Duration> get positionStream => player.stream.position;
  @override
  Stream<Duration> get durationStream => player.stream.duration;
  @override
  Stream<bool> get playingStream => player.stream.playing;
  @override
  Stream<bool> get bufferingStream => player.stream.buffering;
  @override
  Stream<double> get volumeStream => player.stream.volume;

  @override
  Future<void> enterPictureInPicture() async {} // No desktop PiP.

  @override
  Widget buildVideo({BoxFit fit = BoxFit.contain}) =>
      Video(controller: controller, controls: NoVideoControls, fit: fit);
}
