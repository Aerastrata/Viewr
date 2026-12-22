import 'dart:js_interop';

import 'package:web/web.dart' as web;

/// Toggle browser fullscreen on the whole app view so Flutter's own fullscreen
/// layout (the `fullscreen` notifier) expands the player while keeping the
/// Flutter-drawn controls, rather than fullscreening the bare `<video>`.
Future<void> setDocumentFullscreen(bool on) async {
  try {
    if (on) {
      final el = web.document.documentElement;
      if (el != null) await el.requestFullscreen().toDart;
    } else if (web.document.fullscreenElement != null) {
      await web.document.exitFullscreen().toDart;
    }
  } catch (_) {/* fullscreen may be blocked without a user gesture */}
}
