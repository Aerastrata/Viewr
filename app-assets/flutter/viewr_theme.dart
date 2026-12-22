import 'package:flutter/material.dart';

// Viewr design tokens for Flutter. Generated from the web app's design system.
// Icons: add `lucide_icons` to pubspec. Font: add Inter under flutter/fonts in pubspec.

class ViewrPalette {
  final Color bg, bgCard, bgHover, bgInput, text, textMuted, border;
  const ViewrPalette({
    required this.bg,
    required this.bgCard,
    required this.bgHover,
    required this.bgInput,
    required this.text,
    required this.textMuted,
    required this.border,
  });
}

class ViewrColors {
  static const dark = ViewrPalette(
    bg: Color(0xFF0F0F0F),
    bgCard: Color(0xFF181818),
    bgHover: Color(0xFF272727),
    bgInput: Color(0xFF121212),
    text: Color(0xFFF1F1F1),
    textMuted: Color(0xFFAAAAAA),
    border: Color(0xFF3F3F3F),
  );

  static const light = ViewrPalette(
    bg: Color(0xFFFFFFFF),
    bgCard: Color(0xFFF2F2F2),
    bgHover: Color(0xFFE5E5E5),
    bgInput: Color(0xFFF8F8F8),
    text: Color(0xFF0F0F0F),
    textMuted: Color(0xFF606060),
    border: Color(0xFFE0E0E0),
  );

  // Accents & status (theme-independent)
  static const accent = Color(0xFF3B82F6);
  static const accentPressed = Color(0xFF2563EB);
  static const profileDefault = Color(0xFF3EA6FF);
  static const live = Color(0xFFFF0000);
  static const onAccent = Color(0xFFFFFFFF);
  static const success = Color(0xFF22C55E);
  static const warning = Color(0xFFF59E0B);
  static const danger = Color(0xFFF43F5E);

  // Brand
  static const logoBackground = Color(0xFF1E293B);
  static const logoGradient = LinearGradient(
    colors: [Color(0xFF38BDF8), Color(0xFF4F46E5)],
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
  );

  static const profilePalette = <Color>[
    Color(0xFF3EA6FF), Color(0xFFF43F5E), Color(0xFF22C55E), Color(0xFFF59E0B),
    Color(0xFFA855F7), Color(0xFF14B8A6), Color(0xFFEC4899), Color(0xFF64748B),
  ];
}

ThemeData viewrTheme({bool dark = true}) {
  final p = dark ? ViewrColors.dark : ViewrColors.light;
  return ThemeData(
    useMaterial3: true,
    brightness: dark ? Brightness.dark : Brightness.light,
    scaffoldBackgroundColor: p.bg,
    fontFamily: 'Inter',
    colorScheme: ColorScheme(
      brightness: dark ? Brightness.dark : Brightness.light,
      primary: ViewrColors.accent,
      onPrimary: ViewrColors.onAccent,
      secondary: ViewrColors.profileDefault,
      onSecondary: ViewrColors.onAccent,
      surface: p.bgCard,
      onSurface: p.text,
      error: ViewrColors.danger,
      onError: ViewrColors.onAccent,
    ),
    dividerColor: p.border,
  );
}
