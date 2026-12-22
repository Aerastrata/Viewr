import 'dart:io';

import 'player_backend.dart';
import 'backends/better_player_backend.dart';
import 'backends/media_kit_backend.dart';

/// Native: ExoPlayer (better_player_plus) on Android, media_kit/libmpv elsewhere.
PlayerBackend createPlayerBackend() =>
    Platform.isAndroid ? BetterPlayerBackend() : MediaKitBackend();
