import 'package:flutter/material.dart';

/// A bell icon that "rings" — a damped side-to-side swing (pivoting from the top
/// like a hanging bell) — when tapped, then invokes [onTap].
class RingingBell extends StatefulWidget {
  const RingingBell({
    super.key,
    required this.icon,
    required this.onTap,
    this.size = 24,
    this.color,
    this.tooltip,
  });

  final IconData icon;
  final VoidCallback onTap;
  final double size;
  final Color? color;
  final String? tooltip;

  @override
  State<RingingBell> createState() => _RingingBellState();
}

class _RingingBellState extends State<RingingBell>
    with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 650),
  );

  late final Animation<double> _angle = TweenSequence<double>([
    _swing(0, 0.38, 16),
    _swing(0.38, -0.30, 15),
    _swing(-0.30, 0.22, 14),
    _swing(0.22, -0.14, 14),
    _swing(-0.14, 0.06, 14),
    _swing(0.06, 0.0, 27),
  ]).animate(CurvedAnimation(parent: _c, curve: Curves.easeOut));

  TweenSequenceItem<double> _swing(double a, double b, double w) =>
      TweenSequenceItem(tween: Tween(begin: a, end: b), weight: w);

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  void _tap() {
    widget.onTap();
    _c.forward(from: 0);
  }

  @override
  Widget build(BuildContext context) {
    return IconButton(
      tooltip: widget.tooltip,
      onPressed: _tap,
      icon: AnimatedBuilder(
        animation: _angle,
        builder: (context, child) => Transform.rotate(
          angle: _angle.value,
          alignment: Alignment.topCenter,
          child: child,
        ),
        child: Icon(widget.icon, size: widget.size, color: widget.color),
      ),
    );
  }
}
