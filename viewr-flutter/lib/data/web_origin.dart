// Returns the current web origin (scheme://host:port) on web, null on native.
// Conditional import keeps package:web out of native builds.
export 'web_origin_io.dart' if (dart.library.js_interop) 'web_origin_web.dart';
