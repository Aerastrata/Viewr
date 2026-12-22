// Browser fullscreen for the web player. No-op on native (which uses
// SystemChrome). Conditional import keeps package:web out of native builds.
export 'web_fullscreen_io.dart' if (dart.library.js_interop) 'web_fullscreen_web.dart';
