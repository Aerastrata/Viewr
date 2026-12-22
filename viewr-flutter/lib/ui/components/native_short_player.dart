import 'package:flutter/foundation.dart';
import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';

/// Embeds the native ExoPlayer Shorts surface (RESIZE_MODE_ZOOM → crop-fills
/// 9:16, native SurfaceView → light memory). Uses **Hybrid Composition**
/// (`initExpensiveAndroidView`) — the default Virtual Display mode can't render
/// a video surface (you get audio but a black frame). Plays while [active]; the
/// platform view is created/released by the surrounding [PageView] so memory
/// stays bounded.
class NativeShortPlayer extends StatefulWidget {
  const NativeShortPlayer({
    super.key,
    required this.url,
    required this.headers,
    required this.active,
    this.volume = 1.0,
  });

  final String url;
  final Map<String, String> headers;
  final bool active;
  final double volume;

  @override
  State<NativeShortPlayer> createState() => _NativeShortPlayerState();
}

class _NativeShortPlayerState extends State<NativeShortPlayer> {
  MethodChannel? _channel;

  void _onCreated(int id) {
    _channel = MethodChannel('viewr/short_player_$id');
    _channel!.invokeMethod(widget.active ? 'play' : 'pause');
    _channel!.invokeMethod('setVolume', widget.volume);
  }

  @override
  void didUpdateWidget(covariant NativeShortPlayer old) {
    super.didUpdateWidget(old);
    if (old.active != widget.active) {
      _channel?.invokeMethod(widget.active ? 'play' : 'pause');
    }
    if (old.volume != widget.volume) {
      _channel?.invokeMethod('setVolume', widget.volume);
    }
  }

  @override
  Widget build(BuildContext context) {
    const viewType = 'viewr/short_player';
    final creationParams = {
      'url': widget.url,
      'headers': widget.headers,
      'autoplay': widget.active,
    };
    return PlatformViewLink(
      viewType: viewType,
      surfaceFactory: (context, controller) => AndroidViewSurface(
        controller: controller as AndroidViewController,
        gestureRecognizers: const <Factory<OneSequenceGestureRecognizer>>{},
        hitTestBehavior: PlatformViewHitTestBehavior.transparent,
      ),
      onCreatePlatformView: (params) {
        final controller = PlatformViewsService.initExpensiveAndroidView(
          id: params.id,
          viewType: viewType,
          layoutDirection: TextDirection.ltr,
          creationParams: creationParams,
          creationParamsCodec: const StandardMessageCodec(),
          onFocus: () => params.onFocusChanged(true),
        )
          ..addOnPlatformViewCreatedListener(params.onPlatformViewCreated)
          ..addOnPlatformViewCreatedListener(_onCreated)
          ..create();
        return controller;
      },
    );
  }
}
