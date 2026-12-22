import 'package:flutter/material.dart';
import 'package:path_drawing/path_drawing.dart';

/// Renders a stroke-based SVG icon (line-md, Lucide, Tabler, Feather…) and plays
/// a "draw-in" animation: each shape's stroke draws itself. line-md ships its own
/// `<animate>` timings; for sets without them we synthesise a staggered draw.
/// The whole icon is stroked (fills ignored), so it always reads as clean lines.
class AnimatedLineIcon extends StatefulWidget {
  const AnimatedLineIcon(
    this.svg, {
    super.key,
    this.size = 24,
    this.color,
    this.animate = true,
    this.strokeWidth = 2.0,
    this.durationScale = 1.0,
  });

  final String svg;
  final double size;
  final Color? color;
  final bool animate;
  final double strokeWidth;

  /// Multiplies all draw timings — >1 draws slower, <1 faster.
  final double durationScale;

  @override
  State<AnimatedLineIcon> createState() => _AnimatedLineIconState();
}

class _AnimatedLineIconState extends State<AnimatedLineIcon>
    with SingleTickerProviderStateMixin {
  late final List<_Stroke> _strokes =
      _parse(widget.svg, widget.strokeWidth, widget.durationScale);
  late final double _total = _strokes.isEmpty
      ? 0.4
      : _strokes
          .map((s) => s.begin + s.dur)
          .fold<double>(0.35, (a, b) => b > a ? b : a);
  late final AnimationController _c = AnimationController(
    vsync: this,
    duration: Duration(milliseconds: (_total * 1000).round()),
  );

  @override
  void initState() {
    super.initState();
    widget.animate ? _c.forward() : _c.value = 1;
  }

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final color =
        widget.color ?? IconTheme.of(context).color ?? const Color(0xFFF1F1F1);
    return SizedBox(
      width: widget.size,
      height: widget.size,
      child: AnimatedBuilder(
        animation: _c,
        builder: (context, _) => CustomPaint(
          painter: _LineIconPainter(
              strokes: _strokes, time: _c.value * _total, color: color),
        ),
      ),
    );
  }
}

class _Stroke {
  _Stroke(this.path, this.length, this.begin, this.dur, this.width);
  final Path path;
  final double length;
  final double begin;
  final double dur;
  final double width;
}

final _gWidthRe = RegExp(r'<g\b[^>]*?stroke-width="([\d.]+)"');
final _elemRe = RegExp(
    r'<(path|circle|rect|line|polyline|polygon|ellipse)\b([^>]*?)(?:/>|>(.*?)</\1>)',
    dotAll: true);
final _beginRe = RegExp(r'begin="([\d.]+)s"');
final _durRe = RegExp(r'dur="([\d.]+)s"');

double? _attr(String a, String name) =>
    double.tryParse(RegExp('$name="([\\-\\d.]+)"').firstMatch(a)?.group(1) ?? '');

List<_Stroke> _parse(String svg, double defaultWidth, double scale) {
  final gWidth =
      double.tryParse(_gWidthRe.firstMatch(svg)?.group(1) ?? '') ?? defaultWidth;
  final raw = <_Stroke>[];
  var hasExplicit = false;
  for (final m in _elemRe.allMatches(svg)) {
    final tag = m.group(1)!;
    final a = m.group(2) ?? '';
    final inner = m.group(3) ?? '';
    Path? path;
    try {
      path = _shapePath(tag, a);
    } catch (_) {
      path = null;
    }
    if (path == null) continue;
    var length = 0.0;
    for (final metric in path.computeMetrics()) {
      length += metric.length;
    }
    if (length <= 0) continue;
    final w = _attr(a, 'stroke-width') ?? gWidth;
    final beginS = _beginRe.firstMatch(inner)?.group(1);
    final durS = _durRe.firstMatch(inner)?.group(1);
    final begin = double.tryParse(beginS ?? '');
    final dur = double.tryParse(durS ?? '');
    if (begin != null || dur != null) hasExplicit = true;
    raw.add(_Stroke(path, length, begin ?? -1, dur ?? -1, w < 1.5 ? defaultWidth : w));
  }
  // Synthesise a staggered draw for shapes with no explicit timing.
  if (!hasExplicit) {
    final stagger = 0.06 * scale, drawDur = 0.32 * scale;
    return [
      for (var i = 0; i < raw.length; i++)
        _Stroke(raw[i].path, raw[i].length, i * stagger, drawDur, raw[i].width),
    ];
  }
  return [
    for (final s in raw)
      _Stroke(s.path, s.length, (s.begin < 0 ? 0 : s.begin) * scale,
          (s.dur < 0 ? 0 : s.dur) * scale, s.width),
  ];
}

Path? _shapePath(String tag, String a) {
  switch (tag) {
    case 'path':
      final d = RegExp(r'\bd="([^"]*)"').firstMatch(a)?.group(1);
      return (d == null || d.isEmpty) ? null : parseSvgPathData(d);
    case 'circle':
      final cx = _attr(a, 'cx') ?? 0, cy = _attr(a, 'cy') ?? 0, r = _attr(a, 'r') ?? 0;
      return Path()..addOval(Rect.fromCircle(center: Offset(cx, cy), radius: r));
    case 'ellipse':
      final cx = _attr(a, 'cx') ?? 0, cy = _attr(a, 'cy') ?? 0;
      final rx = _attr(a, 'rx') ?? 0, ry = _attr(a, 'ry') ?? 0;
      return Path()
        ..addOval(Rect.fromCenter(
            center: Offset(cx, cy), width: rx * 2, height: ry * 2));
    case 'rect':
      final x = _attr(a, 'x') ?? 0, y = _attr(a, 'y') ?? 0;
      final w = _attr(a, 'width') ?? 0, h = _attr(a, 'height') ?? 0;
      final rx = _attr(a, 'rx') ?? 0;
      return Path()
        ..addRRect(RRect.fromRectAndRadius(
            Rect.fromLTWH(x, y, w, h), Radius.circular(rx)));
    case 'line':
      final x1 = _attr(a, 'x1') ?? 0, y1 = _attr(a, 'y1') ?? 0;
      final x2 = _attr(a, 'x2') ?? 0, y2 = _attr(a, 'y2') ?? 0;
      return Path()
        ..moveTo(x1, y1)
        ..lineTo(x2, y2);
    case 'polyline':
    case 'polygon':
      final pts = RegExp(r'points="([^"]*)"').firstMatch(a)?.group(1);
      if (pts == null) return null;
      final nums = pts
          .trim()
          .split(RegExp(r'[\s,]+'))
          .map(double.tryParse)
          .whereType<double>()
          .toList();
      if (nums.length < 4) return null;
      final path = Path()..moveTo(nums[0], nums[1]);
      for (var i = 2; i + 1 < nums.length; i += 2) {
        path.lineTo(nums[i], nums[i + 1]);
      }
      if (tag == 'polygon') path.close();
      return path;
  }
  return null;
}

class _LineIconPainter extends CustomPainter {
  _LineIconPainter(
      {required this.strokes, required this.time, required this.color});
  final List<_Stroke> strokes;
  final double time;
  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    canvas.scale(size.width / 24.0, size.height / 24.0);
    for (final s in strokes) {
      final frac =
          s.dur <= 0 ? 1.0 : ((time - s.begin) / s.dur).clamp(0.0, 1.0);
      if (frac <= 0) continue;
      final paint = Paint()
        ..style = PaintingStyle.stroke
        ..color = color
        ..strokeWidth = s.width
        ..strokeCap = StrokeCap.round
        ..strokeJoin = StrokeJoin.round;
      if (frac >= 1) {
        canvas.drawPath(s.path, paint);
        continue;
      }
      final target = s.length * frac;
      var drawn = 0.0;
      for (final metric in s.path.computeMetrics()) {
        if (drawn >= target) break;
        final take = (target - drawn).clamp(0.0, metric.length);
        canvas.drawPath(metric.extractPath(0, take), paint);
        drawn += metric.length;
      }
    }
  }

  @override
  bool shouldRepaint(_LineIconPainter old) =>
      old.time != time || old.color != color;
}
