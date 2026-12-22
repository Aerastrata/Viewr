import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import 'profile_avatar.dart';
import 'ringing_bell.dart';

import '../../core/providers.dart';

/// Width at/above which the app uses the web-style top bar + side nav instead of
/// the in-screen header + bottom nav.
const double kWideLayoutBreakpoint = 840;

/// Top app bar: the Viewr wordmark, search, notifications, and the active
/// profile avatar. On wide layouts the global top bar (in the shell) provides
/// this chrome, so the in-screen header collapses to nothing.
class ViewrHeader extends ConsumerWidget {
  const ViewrHeader({
    super.key,
    this.onSearch,
    this.onNotifications,
    this.onAvatar,
  });

  final VoidCallback? onSearch;
  final VoidCallback? onNotifications;
  final VoidCallback? onAvatar;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (MediaQuery.sizeOf(context).width >= kWideLayoutBreakpoint) {
      return const SizedBox.shrink();
    }
    final settings = ref.watch(settingsStoreProvider);
    final name = settings.profileName;

    return SafeArea(
      bottom: false,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 8, 8, 8),
        child: Row(
          children: [
            const ViewrWordmark(),
            const Spacer(),
            if (onSearch != null)
              IconButton(
                onPressed: onSearch,
                icon: const Icon(LucideIcons.search),
                tooltip: 'Search',
              ),
            if (onNotifications != null)
              RingingBell(
                icon: LucideIcons.bell,
                onTap: onNotifications!,
                tooltip: 'Notifications',
              ),
            const SizedBox(width: 4),
            GestureDetector(
              onTap: onAvatar,
              child: ProfileAvatar(
                avatar: settings.profileAvatar,
                colorHex: settings.profileColor,
                name: name,
                size: 32,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// The Viewr brand mark + "Viewr" wordmark, reused by the header and the top bar.
class ViewrWordmark extends StatelessWidget {
  const ViewrWordmark({super.key, this.markSize = 24, this.textSize = 22});
  final double markSize;
  final double textSize;

  @override
  Widget build(BuildContext context) => Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          ViewrPlayMark(size: markSize),
          const SizedBox(width: 6),
          Text.rich(
            const TextSpan(children: [
              TextSpan(text: 'V', style: TextStyle(color: Color(0xFF3B82F6))),
              TextSpan(text: 'iewr', style: TextStyle(color: Color(0xFFF1F1F1))),
            ]),
            style: TextStyle(fontSize: textSize, fontWeight: FontWeight.bold),
          ),
        ],
      );
}

/// The Viewr brand mark: a hollow play triangle stroked with a diagonal
/// blue→indigo gradient. Ported from the Kotlin `ViewrLogo` canvas (24×24 grid).
class ViewrPlayMark extends StatelessWidget {
  const ViewrPlayMark({super.key, this.size = 24});
  final double size;
  @override
  Widget build(BuildContext context) =>
      CustomPaint(size: Size.square(size), painter: _PlayMarkPainter());
}

class _PlayMarkPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final s = size.shortestSide / 24.0;
    final path = Path()
      ..moveTo(7 * s, 4.2 * s)
      ..lineTo(19.5 * s, 12 * s)
      ..lineTo(7 * s, 19.8 * s)
      ..close();
    final paint = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2.2 * s
      ..strokeJoin = StrokeJoin.round
      ..strokeCap = StrokeCap.round
      ..shader = const LinearGradient(
        begin: Alignment.topLeft,
        end: Alignment.bottomRight,
        colors: [Color(0xFF38BDF8), Color(0xFF4F46E5)],
      ).createShader(Offset.zero & size);
    canvas.drawPath(path, paint);
  }

  @override
  bool shouldRepaint(_PlayMarkPainter oldDelegate) => false;
}
