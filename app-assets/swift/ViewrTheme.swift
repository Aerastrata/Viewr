import SwiftUI

// Viewr design tokens for SwiftUI. Generated from the web app's design system.
// Usage: `Color.viewr.bg`, `ViewrTheme.current(scheme).text`, etc.

extension Color {
    init(hex: String) {
        let s = Scanner(string: hex.hasPrefix("#") ? String(hex.dropFirst()) : hex)
        var rgb: UInt64 = 0
        s.scanHexInt64(&rgb)
        self.init(
            .sRGB,
            red:   Double((rgb >> 16) & 0xFF) / 255,
            green: Double((rgb >> 8)  & 0xFF) / 255,
            blue:  Double(rgb & 0xFF) / 255,
            opacity: 1
        )
    }
}

struct ViewrPalette {
    let bg, bgCard, bgHover, bgInput, text, textMuted, border: Color
}

enum ViewrTheme {
    // MARK: Themes
    static let dark = ViewrPalette(
        bg:        Color(hex: "#0f0f0f"),
        bgCard:    Color(hex: "#181818"),
        bgHover:   Color(hex: "#272727"),
        bgInput:   Color(hex: "#121212"),
        text:      Color(hex: "#f1f1f1"),
        textMuted: Color(hex: "#aaaaaa"),
        border:    Color(hex: "#3f3f3f")
    )

    static let light = ViewrPalette(
        bg:        Color(hex: "#ffffff"),
        bgCard:    Color(hex: "#f2f2f2"),
        bgHover:   Color(hex: "#e5e5e5"),
        bgInput:   Color(hex: "#f8f8f8"),
        text:      Color(hex: "#0f0f0f"),
        textMuted: Color(hex: "#606060"),
        border:    Color(hex: "#e0e0e0")
    )

    static func current(_ scheme: ColorScheme) -> ViewrPalette {
        scheme == .dark ? dark : light
    }

    // MARK: Accents & status (theme-independent)
    static let accent        = Color(hex: "#3b82f6")
    static let accentPressed = Color(hex: "#2563eb")
    static let profileDefault = Color(hex: "#3ea6ff")
    static let live          = Color(hex: "#ff0000")
    static let onAccent      = Color(hex: "#ffffff")
    static let success       = Color(hex: "#22c55e")
    static let warning       = Color(hex: "#f59e0b")
    static let danger        = Color(hex: "#f43f5e")

    // MARK: Brand
    static let logoBackground   = Color(hex: "#1e293b")
    static let logoGradient = LinearGradient(
        colors: [Color(hex: "#38bdf8"), Color(hex: "#4f46e5")],
        startPoint: .topLeading, endPoint: .bottomTrailing
    )

    // MARK: Profile accent palette
    static let profilePalette: [Color] = [
        "#3ea6ff", "#f43f5e", "#22c55e", "#f59e0b",
        "#a855f7", "#14b8a6", "#ec4899", "#64748b"
    ].map { Color(hex: $0) }

    // MARK: Typography — bundle Inter-*.ttf in the app target and register in Info.plist
    static let fontFamily = "Inter"
}
