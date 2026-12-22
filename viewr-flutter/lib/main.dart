import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:media_kit/media_kit.dart';
import 'package:permission_handler/permission_handler.dart';

import 'app.dart';
import 'core/providers.dart';
import 'data/settings_store.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  // Native-only startup: media_kit backs the Linux/desktop player and the
  // notification permission feeds the media-controls notification. On web the
  // player is <video>/dash.js and neither applies.
  if (!kIsWeb) {
    // media_kit backs the Linux/desktop player; Android uses ExoPlayer
    // (better_player). See backend_factory.
    MediaKit.ensureInitialized();
    // Ask for notification permission (Android 13+); best-effort, never blocks.
    Permission.notification.request().ignore();
  }
  // Hydrate persisted server URL + token into Session before the first request.
  final settings = await SettingsStore.create();

  runApp(
    ProviderScope(
      overrides: [settingsStoreProvider.overrideWithValue(settings)],
      child: const ViewrApp(),
    ),
  );
}
