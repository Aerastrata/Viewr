import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

/// A thumbs-up (or down) that pops and bursts a ring of particles when toggled
/// on — the YouTube-style like micro-interaction. Parent owns [liked]; taps call
/// [onChanged].
class LikeButton extends StatefulWidget {
  const LikeButton({
    super.key,
    required this.liked,
    required this.onChanged,
    this.down = false,
    this.size = 28,
    this.color,
    this.activeColor,
  });

  final bool liked;
  final ValueChanged<bool> onChanged;

  /// Render/animate a thumbs-DOWN instead of up (no particle burst).
  final bool down;
  final double size;
  final Color? color;
  final Color? activeColor;

  @override
  State<LikeButton> createState() => _LikeButtonState();
}

class _LikeButtonState extends State<LikeButton>
    with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 500),
  );

  // 1 → 1.3 → 1 pop.
  late final Animation<double> _scale = TweenSequence<double>([
    TweenSequenceItem(
        tween: Tween(begin: 1.0, end: 1.32)
            .chain(CurveTween(curve: Curves.easeOut)),
        weight: 38),
    TweenSequenceItem(
        tween: Tween(begin: 1.32, end: 1.0)
            .chain(CurveTween(curve: Curves.easeIn)),
        weight: 62),
  ]).animate(_c);

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  void _tap() {
    final next = !widget.liked;
    widget.onChanged(next);
    if (next) _c.forward(from: 0); // only animate on turning ON
  }

  @override
  Widget build(BuildContext context) {
    final base = widget.color ?? Colors.white;
    final active = widget.activeColor ?? Theme.of(context).colorScheme.primary;
    final color = widget.liked ? active : base;
    // Lucide is outline-only, so liked/disliked state reads via [color] (accent)
    // rather than a filled variant; the pop + burst animation carries the rest.
    final icon = widget.down ? LucideIcons.thumbsDown : LucideIcons.thumbsUp;
    final box = widget.size * 2;
    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: _tap,
      child: SizedBox(
        width: box,
        height: box,
        child: AnimatedBuilder(
          animation: _c,
          builder: (context, _) => Stack(
            alignment: Alignment.center,
            children: [
              if (!widget.down && _c.isAnimating)
                CustomPaint(
                  size: Size(box, box),
                  painter: _BurstPainter(progress: _c.value, color: active),
                ),
              Transform.scale(
                scale: widget.down ? 1.0 : _scale.value,
                child: Icon(icon, color: color, size: widget.size),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _BurstPainter extends CustomPainter {
  _BurstPainter({required this.progress, required this.color});
  final double progress;
  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    if (progress <= 0.05 || progress >= 1) return;
    final center = size.center(Offset.zero);
    final ease = Curves.easeOut.transform(progress);
    final opacity = (1.0 - progress).clamp(0.0, 1.0);
    final paint = Paint()
      ..color = color.withValues(alpha: opacity)
      ..strokeWidth = 2
      ..strokeCap = StrokeCap.round;
    const n = 7;
    final rStart = size.width * (0.22 + 0.24 * ease);
    final segLen = size.width * 0.10 * (1 - progress);
    for (var i = 0; i < n; i++) {
      final a = (i / n) * 2 * math.pi - math.pi / 2;
      final dir = Offset(math.cos(a), math.sin(a));
      canvas.drawLine(
          center + dir * rStart, center + dir * (rStart + segLen), paint);
    }
  }

  @override
  bool shouldRepaint(_BurstPainter old) => old.progress != progress;
}
