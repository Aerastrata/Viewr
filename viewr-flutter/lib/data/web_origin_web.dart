import 'package:web/web.dart' as web;

/// The origin the web app was served from — the same-origin gateway, so the web
/// client always talks to the `/api` on its own host (no CORS, dev or prod).
String? currentWebOrigin() {
  final origin = web.window.location.origin;
  return origin.isEmpty ? null : origin;
}
