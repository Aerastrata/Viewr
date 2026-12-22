// Platform-selected [PlayerBackend] factory. Conditional import keeps
// native-only plugins (better_player_plus, media_kit) out of the web build and
// the web-only backend (dart:ui_web / package:web) out of native builds.
export 'backend_factory_io.dart' if (dart.library.js_interop) 'backend_factory_web.dart';
