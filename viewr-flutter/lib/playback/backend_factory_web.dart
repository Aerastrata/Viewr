import 'player_backend.dart';
import 'backends/web_player_backend.dart';

/// Web: an HTML `<video>` driven by dash.js.
PlayerBackend createPlayerBackend() => WebPlayerBackend();
