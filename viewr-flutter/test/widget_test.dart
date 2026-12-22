// Basic smoke test for the Media label helpers (no network / no player).
import 'package:flutter_test/flutter_test.dart';
import 'package:viewr/data/ui_video.dart';

void main() {
  test('durationLabel formats hours and minutes', () {
    expect(Media.durationLabel(0), '');
    expect(Media.durationLabel(65), '1:05');
    expect(Media.durationLabel(3661), '1:01:01');
  });

  test('viewsLabel abbreviates large counts', () {
    expect(Media.viewsLabel(0), '');
    expect(Media.viewsLabel(999), '999 views');
    expect(Media.viewsLabel(1500), '1.5K views');
    expect(Media.viewsLabel(2000000), '2.0M views');
  });
}
