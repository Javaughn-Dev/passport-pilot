/*
 * Type.kt: text styles (font, thickness and size).
 *
 * Anything not listed here uses Android's standard style. "sp" is a text size that also
 * respects the font size chosen in the phone's settings.
 */
package com.passportpilot.app.ui.theme

import androidx.compose.material3.Typography
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

val Typography = Typography(
    // bodyLarge is the normal text used almost everywhere in the app.
    bodyLarge = TextStyle(
        fontFamily = FontFamily.Default,
        fontWeight = FontWeight.Normal,
        fontSize = 16.sp, // SAFE TO CHANGE: normal text size
        lineHeight = 24.sp, // Keep this about 1.5 times fontSize
        letterSpacing = 0.5.sp,
    ),
)
