import 'dart:async';

import 'package:flutter/material.dart' show ThemeMode;
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../data/repository.dart';
import '../data/settings_store.dart';
import '../playback/playback_controller.dart';

/// The hydrated settings store. Overridden in `main()` with the instance created
/// (and hydrated into [Session]) at startup, so it is synchronously available.
final settingsStoreProvider = Provider<SettingsStore>(
  (ref) => throw UnimplementedError('settingsStoreProvider must be overridden'),
);

/// App-wide repository — the single seam every screen uses to reach the server.
final repositoryProvider = Provider<Repository>(
  (ref) => Repository(ref.watch(settingsStoreProvider)),
);

ThemeMode _themeModeFrom(String s) => switch (s) {
      'dark' => ThemeMode.dark,
      'light' => ThemeMode.light,
      _ => ThemeMode.system,
    };

/// Reactive UI theme mode, persisted device-locally in [SettingsStore]. Driving
/// the MaterialApp off this lets the account menu's Appearance sub-view switch
/// System/Dark/Light live (mirrors the web client's `viewr:theme`).
class ThemeModeNotifier extends Notifier<ThemeMode> {
  @override
  ThemeMode build() =>
      _themeModeFrom(ref.read(settingsStoreProvider).themeMode);

  Future<void> set(String mode) async {
    await ref.read(settingsStoreProvider).setThemeMode(mode);
    state = _themeModeFrom(mode);
  }
}

final themeModeProvider =
    NotifierProvider<ThemeModeNotifier, ThemeMode>(ThemeModeNotifier.new);

/// Reactive content region (ISO code), persisted device-locally. Backs the
/// account menu's Location sub-view.
class RegionNotifier extends Notifier<String> {
  @override
  String build() => ref.read(settingsStoreProvider).region;

  Future<void> set(String code) async {
    await ref.read(settingsStoreProvider).setRegion(code);
    state = code;
  }
}

final regionProvider =
    NotifierProvider<RegionNotifier, String>(RegionNotifier.new);

/// Bumped whenever the active profile changes (switch/create/edit) so the corner
/// avatar and header rebuild without a full navigation. Mirrors the web client's
/// `viewr:profile-updated` event.
class ProfileRevisionNotifier extends Notifier<int> {
  @override
  int build() => 0;
  void bump() => state = state + 1;
}

final profileRevisionProvider =
    NotifierProvider<ProfileRevisionNotifier, int>(ProfileRevisionNotifier.new);

/// The per-profile settings blob (`/api/settings`), cached app-wide so playback,
/// feed, search and nav can read it synchronously with sensible defaults. Loads
/// once, edits in place, and writes back whole (debounced) — preserving web-only
/// keys. Widgets `watch` it to react; call sites read typed getters off the
/// notifier.
class SettingsNotifier extends Notifier<Map<String, dynamic>> {
  Timer? _saveTimer;

  @override
  Map<String, dynamic> build() {
    _load();
    ref.onDispose(() => _saveTimer?.cancel());
    return const {};
  }

  Future<void> _load() async {
    try {
      state = await ref.read(repositoryProvider).settings();
    } catch (_) {
      // keep defaults; a logged-out/offline start just uses fallbacks
    }
  }

  /// Reload after a profile switch / login.
  void reload() => _load();

  void set(String key, Object value) {
    state = {...state, key: value};
    _saveTimer?.cancel();
    _saveTimer = Timer(const Duration(milliseconds: 600), () {
      ref.read(repositoryProvider).saveSettings(state).catchError((_) {});
    });
  }

  bool boolOr(String key, bool def) =>
      state[key] is bool ? state[key] as bool : def;
  String strOr(String key, String def) =>
      state[key] is String ? state[key] as String : def;
  int intOr(String key, int def) =>
      state[key] is num ? (state[key] as num).toInt() : def;
}

final settingsProvider =
    NotifierProvider<SettingsNotifier, Map<String, dynamic>>(
        SettingsNotifier.new);

/// App-scoped owner of the single playback session (media_kit Player).
final playbackControllerProvider = Provider<PlaybackController>((ref) {
  final controller = PlaybackController(ref.watch(repositoryProvider), ref);
  ref.onDispose(controller.dispose);
  return controller;
});

/// True while a tapped video is buffering before the watch page opens — drives
/// the top loading bar (YouTube-style: stay on the current page until ready).
class VideoLaunchNotifier extends Notifier<bool> {
  @override
  bool build() => false;
  void set(bool value) => state = value;
}

final videoLaunchProvider =
    NotifierProvider<VideoLaunchNotifier, bool>(VideoLaunchNotifier.new);
