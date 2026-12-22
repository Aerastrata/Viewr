import 'package:flutter/material.dart';
import 'package:flutter_svg/flutter_svg.dart';

/// Official service mark (Piped / yt-dlp / Invidious), tinted to the theme so the
/// monochrome logos stay legible in light and dark.
class ServiceLogo extends StatelessWidget {
  const ServiceLogo({super.key, required this.kind, this.size = 28, this.color});

  final String kind;
  final double size;
  final Color? color;

  static const _assets = {
    'piped': 'assets/logos/piped.svg',
    'ytdlp': 'assets/logos/ytdlp.svg',
    'invidious': 'assets/logos/invidious.svg',
  };

  static const labels = {'piped': 'Piped', 'ytdlp': 'yt-dlp', 'invidious': 'Invidious'};

  @override
  Widget build(BuildContext context) {
    final path = _assets[kind];
    final tint = color ?? Theme.of(context).colorScheme.onSurface;
    if (path == null) {
      return Icon(Icons.dns_outlined, size: size, color: tint);
    }
    return SvgPicture.asset(
      path,
      width: size,
      height: size,
      fit: BoxFit.contain,
      colorFilter: ColorFilter.mode(tint, BlendMode.srcIn),
    );
  }
}
