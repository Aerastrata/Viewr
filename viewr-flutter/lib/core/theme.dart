import 'package:flutter/material.dart';

/// Viewr design tokens, from `app-assets/` (the cross-platform design system).
/// The dark theme is the default; light is the alternate.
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

  // Accents & status (theme-independent).
  static const accent = Color(0xFF3B82F6);
  static const accentPressed = Color(0xFF2563EB);
  static const profileDefault = Color(0xFF3EA6FF);
  static const live = Color(0xFFFF0000);
  static const onAccent = Color(0xFFFFFFFF);
  static const success = Color(0xFF22C55E);
  static const warning = Color(0xFFF59E0B);
  static const danger = Color(0xFFF43F5E);

  static const profilePalette = <Color>[
    Color(0xFF3EA6FF), Color(0xFFF43F5E), Color(0xFF22C55E), Color(0xFFF59E0B),
    Color(0xFFA855F7), Color(0xFF14B8A6), Color(0xFFEC4899), Color(0xFF64748B),
  ];
}

ThemeData _viewrTheme(bool dark) {
  final p = dark ? ViewrColors.dark : ViewrColors.light;
  final scheme = ColorScheme(
    brightness: dark ? Brightness.dark : Brightness.light,
    primary: ViewrColors.accent,
    onPrimary: ViewrColors.onAccent,
    secondary: ViewrColors.accent,
    onSecondary: ViewrColors.onAccent,
    surface: p.bgCard,
    onSurface: p.text,
    onSurfaceVariant: p.textMuted,
    surfaceContainerHighest: p.bgHover,
    outline: p.border,
    error: ViewrColors.danger,
    onError: ViewrColors.onAccent,
  );
  // Kill the pale rectangular "box" Flutter draws on InkWells/buttons in every
  // interactive state — hover, focus, AND press (an unclipped rectangle that
  // doesn't match rounded shapes). No ink splash, no overlay, fully flat.
  final buttonOverlay =
      WidgetStateProperty.all<Color?>(Colors.transparent);

  return ThemeData(
    useMaterial3: true,
    brightness: dark ? Brightness.dark : Brightness.light,
    scaffoldBackgroundColor: p.bg,
    colorScheme: scheme,
    dividerColor: p.border,
    // No ripple/splash on taps (the press ink filled the rectangle as a box).
    splashFactory: NoSplash.splashFactory,
    splashColor: Colors.transparent,
    highlightColor: Colors.transparent,
    focusColor: Colors.transparent,
    hoverColor: Colors.transparent,
    iconButtonTheme: IconButtonThemeData(
      style: ButtonStyle(overlayColor: buttonOverlay),
    ),
    textButtonTheme: TextButtonThemeData(
      style: ButtonStyle(overlayColor: buttonOverlay),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: ButtonStyle(overlayColor: buttonOverlay),
    ),
    popupMenuTheme: PopupMenuThemeData(color: p.bgCard),
    // Bottom nav: the selected item is the brand accent blue.
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: p.bg,
      indicatorColor: ViewrColors.accent.withValues(alpha: 0.18),
      iconTheme: WidgetStateProperty.resolveWith((states) => IconThemeData(
            color: states.contains(WidgetState.selected)
                ? ViewrColors.accent
                : p.textMuted,
          )),
      labelTextStyle: WidgetStateProperty.resolveWith((states) => TextStyle(
            fontSize: 12,
            fontWeight: FontWeight.w600,
            color: states.contains(WidgetState.selected)
                ? ViewrColors.accent
                : p.textMuted,
          )),
    ),
  );
}

final ThemeData viewrDarkTheme = _viewrTheme(true);
final ThemeData viewrLightTheme = _viewrTheme(false);
