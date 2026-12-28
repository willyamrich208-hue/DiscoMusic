package com.melodify.app.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

object MelodifyColors {
    val Obsidian = Color(0xFF0B0B0E)
    val Graphite = Color(0xFF121216)
    val SurfaceElevated = Color(0xFF18181E)
    val SurfaceCard = Color(0xFF1D1D24)
    val Hairline = Color(0xFF282832)
    val ElectricLime = Color(0xFFEFF266)
    val ElectricLimeMuted = Color(0xFFB8BC45)
    val TextPrimary = Color(0xFFF4F4F5)
    val TextSecondary = Color(0xFFA1A1AA)
    val TextTertiary = Color(0xFF71717A)
    val ErrorRed = Color(0xFFEF4444)
    val SuccessGreen = Color(0xFF22C55E)
}

private val MelodifyDarkScheme = darkColorScheme(
    primary = MelodifyColors.ElectricLime,
    onPrimary = Color(0xFF0B0B0E),
    primaryContainer = Color(0xFF2A2B12),
    onPrimaryContainer = MelodifyColors.ElectricLime,
    secondary = Color(0xFF3F3F46),
    onSecondary = MelodifyColors.TextPrimary,
    background = MelodifyColors.Obsidian,
    onBackground = MelodifyColors.TextPrimary,
    surface = MelodifyColors.Graphite,
    onSurface = MelodifyColors.TextPrimary,
    surfaceVariant = MelodifyColors.SurfaceCard,
    onSurfaceVariant = MelodifyColors.TextSecondary,
    outline = MelodifyColors.Hairline,
    error = MelodifyColors.ErrorRed,
    onError = Color.White
)

private val MelodifyTypography = Typography(
    displaySmall = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Bold,
        fontSize = 30.sp,
        lineHeight = 36.sp,
        letterSpacing = (-0.8).sp
    ),
    headlineMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Bold,
        fontSize = 24.sp,
        lineHeight = 30.sp,
        letterSpacing = (-0.5).sp
    ),
    headlineSmall = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 20.sp,
        lineHeight = 26.sp,
        letterSpacing = (-0.3).sp
    ),
    titleLarge = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 18.sp,
        lineHeight = 24.sp
    ),
    titleMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Medium,
        fontSize = 15.sp,
        lineHeight = 20.sp
    ),
    bodyLarge = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Normal,
        fontSize = 15.sp,
        lineHeight = 21.sp
    ),
    bodyMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Normal,
        fontSize = 13.sp,
        lineHeight = 18.sp
    ),
    labelLarge = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 13.sp,
        lineHeight = 16.sp
    ),
    labelMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Medium,
        fontSize = 11.sp,
        lineHeight = 14.sp
    )
)

@Composable
fun MelodifyTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = MelodifyDarkScheme,
        typography = MelodifyTypography,
        content = content
    )
}
