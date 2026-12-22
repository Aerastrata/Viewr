import 'dart:convert';
import 'dart:typed_data';

import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';

import '../../data/ui_video.dart';

/// A circular profile avatar that renders, in order of preference:
///  - a base64 `data:` URL (uploaded pictures are stored this way) via memory,
///  - an http/relative URL routed through the image proxy,
///  - otherwise the profile colour with the name's initial.
class ProfileAvatar extends StatelessWidget {
  const ProfileAvatar({
    super.key,
    required this.avatar,
    required this.colorHex,
    required this.name,
    this.size = 64,
  });

  /// Raw avatar value from the profile/settings — a data URL, http/relative URL,
  /// or empty.
  final String avatar;
  final String colorHex;
  final String name;
  final double size;

  @override
  Widget build(BuildContext context) {
    final color = parseHexColor(colorHex) ?? Theme.of(context).colorScheme.primary;
    final initial = name.trim().isEmpty ? '•' : name.trim()[0].toUpperCase();
    final fallback = Container(
      width: size,
      height: size,
      color: color,
      alignment: Alignment.center,
      child: Text(initial, style: TextStyle(color: Colors.white, fontSize: size * 0.42)),
    );

    Widget child;
    if (avatar.startsWith('data:')) {
      final bytes = _decodeDataUrl(avatar);
      child = bytes == null
          ? fallback
          : Image.memory(bytes,
              width: size, height: size, fit: BoxFit.cover, errorBuilder: (_, _, _) => fallback);
    } else {
      final url = Media.imageProxy(avatar);
      child = url.isEmpty
          ? fallback
          : CachedNetworkImage(
              imageUrl: url,
              width: size,
              height: size,
              fit: BoxFit.cover,
              placeholder: (_, _) => fallback,
              errorWidget: (_, _, _) => fallback,
            );
    }
    return ClipOval(child: SizedBox(width: size, height: size, child: child));
  }

  static Uint8List? _decodeDataUrl(String dataUrl) {
    try {
      final comma = dataUrl.indexOf(',');
      if (comma < 0) return null;
      return base64Decode(dataUrl.substring(comma + 1));
    } catch (_) {
      return null;
    }
  }
}

/// Parse a `#RRGGBB` (or `RRGGBB`) hex colour; null when invalid.
Color? parseHexColor(String hex) {
  var h = hex.replaceFirst('#', '');
  if (h.length == 6) h = 'FF$h';
  final v = int.tryParse(h, radix: 16);
  return v == null ? null : Color(v);
}
