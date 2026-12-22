package app.viewr.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Brush

// Viewr design tokens for Jetpack Compose. Generated from the web app's design system.

object ViewrPalette {
    // Dark (default)
    object Dark {
        val bg        = Color(0xFF0F0F0F)
        val bgCard    = Color(0xFF181818)
        val bgHover   = Color(0xFF272727)
        val bgInput   = Color(0xFF121212)
        val text      = Color(0xFFF1F1F1)
        val textMuted = Color(0xFFAAAAAA)
        val border    = Color(0xFF3F3F3F)
    }
    // Light
    object Light {
        val bg        = Color(0xFFFFFFFF)
        val bgCard    = Color(0xFFF2F2F2)
        val bgHover   = Color(0xFFE5E5E5)
        val bgInput   = Color(0xFFF8F8F8)
        val text      = Color(0xFF0F0F0F)
        val textMuted = Color(0xFF606060)
        val border    = Color(0xFFE0E0E0)
    }

    // Accents & status (theme-independent)
    val accent         = Color(0xFF3B82F6)
    val accentPressed  = Color(0xFF2563EB)
    val profileDefault = Color(0xFF3EA6FF)
    val live           = Color(0xFFFF0000)
    val onAccent       = Color(0xFFFFFFFF)
    val success        = Color(0xFF22C55E)
    val warning        = Color(0xFFF59E0B)
    val danger         = Color(0xFFF43F5E)

    // Brand
    val logoBackground = Color(0xFF1E293B)
    val logoGradient = Brush.linearGradient(listOf(Color(0xFF38BDF8), Color(0xFF4F46E5)))

    // Profile accent palette
    val profilePalette = listOf(
        Color(0xFF3EA6FF), Color(0xFFF43F5E), Color(0xFF22C55E), Color(0xFFF59E0B),
        Color(0xFFA855F7), Color(0xFF14B8A6), Color(0xFFEC4899), Color(0xFF64748B)
    )
}

// Map onto Material 3. Bundle Inter as a FontFamily and pass it into Typography.
private val DarkColors = darkColorScheme(
    primary = ViewrPalette.accent,
    onPrimary = ViewrPalette.onAccent,
    background = ViewrPalette.Dark.bg,
    onBackground = ViewrPalette.Dark.text,
    surface = ViewrPalette.Dark.bgCard,
    onSurface = ViewrPalette.Dark.text,
    surfaceVariant = ViewrPalette.Dark.bgHover,
    outline = ViewrPalette.Dark.border,
    error = ViewrPalette.danger,
)

private val LightColors = lightColorScheme(
    primary = ViewrPalette.accent,
    onPrimary = ViewrPalette.onAccent,
    background = ViewrPalette.Light.bg,
    onBackground = ViewrPalette.Light.text,
    surface = ViewrPalette.Light.bgCard,
    onSurface = ViewrPalette.Light.text,
    surfaceVariant = ViewrPalette.Light.bgHover,
    outline = ViewrPalette.Light.border,
    error = ViewrPalette.danger,
)

@Composable
fun ViewrTheme(darkTheme: Boolean = true, content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = if (darkTheme) DarkColors else LightColors,
        content = content,
    )
}
