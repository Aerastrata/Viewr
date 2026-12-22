import 'package:web/web.dart' as web;

/// Wheel-scroll speed multiplier for web. Flutter web under-shoots native
/// browser wheel distance, so we scale it up. Tune live without a rebuild:
///   localStorage.setItem('viewr-scroll-speed', '2.0'); location.reload();
double webScrollSpeed() {
  try {
    final v = web.window.localStorage.getItem('viewr-scroll-speed');
    final d = v == null ? null : double.tryParse(v);
    if (d != null && d > 0) return d;
  } catch (_) {}
  return 1.6; // default boost toward native distance-per-notch
}
