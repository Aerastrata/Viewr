package com.viewr.viewr

import android.content.Context
import android.util.Log
import android.view.LayoutInflater
import android.view.View
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.ui.PlayerView
import io.flutter.plugin.common.BinaryMessenger
import io.flutter.plugin.common.MethodCall
import io.flutter.plugin.common.MethodChannel
import io.flutter.plugin.platform.PlatformView

/// A single Shorts video surface backed by a native ExoPlayer + PlayerView with
/// RESIZE_MODE_ZOOM (crop-to-fill 9:16 like YouTube). Loops. Play/pause/volume
/// are driven from Dart over a per-view MethodChannel.
@UnstableApi
class ShortPlayerView(
    context: Context,
    viewId: Int,
    args: Map<String, Any?>,
    messenger: BinaryMessenger,
) : PlatformView, MethodChannel.MethodCallHandler {

    private val player: ExoPlayer
    private val playerView: PlayerView
    private val channel = MethodChannel(messenger, "viewr/short_player_$viewId")

    init {
        val url = args["url"] as? String ?: ""
        @Suppress("UNCHECKED_CAST")
        val headers = (args["headers"] as? Map<String, String>) ?: emptyMap()
        val autoplay = (args["autoplay"] as? Boolean) ?: false

        val httpFactory = DefaultHttpDataSource.Factory().apply {
            if (headers.isNotEmpty()) setDefaultRequestProperties(headers)
        }
        // ExoPlayer can't infer DASH from our extension-less URL, so declare the
        // MIME type explicitly (application/dash+xml).
        val mediaItem = MediaItem.Builder()
            .setUri(url)
            .setMimeType(MimeTypes.APPLICATION_MPD)
            .build()
        player = ExoPlayer.Builder(context)
            .setMediaSourceFactory(DefaultMediaSourceFactory(httpFactory))
            .build()
            .apply {
                repeatMode = Player.REPEAT_MODE_ONE
                addListener(object : Player.Listener {
                    override fun onPlayerError(error: PlaybackException) {
                        Log.e("ShortPlayer", "playback error: ${error.errorCodeName}", error)
                    }
                })
                setMediaItem(mediaItem)
                prepare()
                playWhenReady = autoplay
            }

        // Inflate the PlayerView from XML so it uses a TextureView surface
        // (surface_type=texture_view) — a SurfaceView renders black inside a
        // Flutter platform view. resize_mode=zoom is set in the layout too.
        playerView = (LayoutInflater.from(context)
            .inflate(R.layout.short_player_view, null) as PlayerView)
            .apply { this.player = player }
        channel.setMethodCallHandler(this)
    }

    override fun getView(): View = playerView

    override fun dispose() {
        channel.setMethodCallHandler(null)
        playerView.player = null
        player.release()
    }

    override fun onMethodCall(call: MethodCall, result: MethodChannel.Result) {
        when (call.method) {
            "play" -> { player.playWhenReady = true; result.success(null) }
            "pause" -> { player.playWhenReady = false; result.success(null) }
            "setVolume" -> {
                player.volume = (call.arguments as? Double)?.toFloat() ?: 1f
                result.success(null)
            }
            else -> result.notImplemented()
        }
    }
}
