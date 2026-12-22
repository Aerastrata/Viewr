/// Web wheel-scroll speed multiplier, tunable at runtime via localStorage on web
/// (`viewr-scroll-speed`). Native platforms don't use it.
export 'scroll_tuning_io.dart'
    if (dart.library.js_interop) 'scroll_tuning_web.dart';
