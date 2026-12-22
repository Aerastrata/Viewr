package com.viewr.viewr

import androidx.media3.common.util.UnstableApi
import cl.puntito.simple_pip_mode.PipCallbackHelperActivityWrapper
import io.flutter.embedding.engine.FlutterEngine

// Extends the simple_pip_mode wrapper (instead of plain FlutterActivity) so
// Picture-in-Picture mode changes are forwarded to Dart — this is what lets
// PipWidget swap to the video-only view and deliver PiP action callbacks.
@UnstableApi
class MainActivity : PipCallbackHelperActivityWrapper() {
    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        // Native ExoPlayer surface for the Clips (Shorts) player.
        flutterEngine.platformViewsController.registry.registerViewFactory(
            "viewr/short_player",
            ShortPlayerFactory(flutterEngine.dartExecutor.binaryMessenger),
        )
    }
}
