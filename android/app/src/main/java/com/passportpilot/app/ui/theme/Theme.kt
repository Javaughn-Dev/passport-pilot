/*
 * Theme.kt: tells Android which color from Color.kt to use for each job.
 *
 * To change a color, edit Color.kt. You'd only edit this file to give a color a different job.
 */
package com.passportpilot.app.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable

// Names starting with "on" are for text drawn on top of something.
// For example, onPrimary is the text color on a primary-colored button.
private val PassportColors = darkColorScheme(
    primary = Teal,
    onPrimary = DarkText,
    secondaryContainer = SelectedChip,
    onSecondaryContainer = LightText,
    background = PageBackground,
    onBackground = LightText,
    surface = PageBackground,
    onSurface = LightText,
    onSurfaceVariant = SoftText,
    surfaceContainerHighest = CardBackground,
    error = ErrorRed,
)

/** Wrap any screen in this to give it the app's colors and text styles. */
@Composable
fun PassportPilotTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = PassportColors,
        typography = Typography, // Text styles, from Type.kt
        content = content,
    )
}
