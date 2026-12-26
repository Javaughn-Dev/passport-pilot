/*
 * Color.kt: every color used in the app. A great place to experiment!
 *
 * A color is written as 0xFF followed by six characters: two for red, two for green, two for blue.
 * To use a color you find online, such as #59E2D6, replace the # with 0xFF to get 0xFF59E2D6.
 */
package com.passportpilot.app.ui.theme

import androidx.compose.ui.graphics.Color

// SAFE TO CHANGE: all of these. Keep text light and backgrounds dark so everything stays readable.
val Teal = Color(0xFF59E2D6) // Buttons and the fuel bar
val DarkText = Color(0xFF06201E) // Text on top of teal buttons
val PageBackground = Color(0xFF101419) // Behind everything. Also set in res/values/colors.xml
val CardBackground = Color(0xFF222A33) // The fuel card
val LightText = Color(0xFFF6F8FB) // Main text
val SoftText = Color(0xFFBAC4D0) // Less important text
val SelectedChip = Color(0xFF24494B) // The chosen source button
val WarningAmber = Color(0xFFFFCB68) // Low fuel
val SimulatedPurple = Color(0xFFC9B6FF) // Practice data, so it stands out from the real thing
val ErrorRed = Color(0xFFFFB4AB) // Error messages
