/*
 * MainActivity.kt: the front door of the app. Android starts here when you tap the icon.
 *
 * It decides which of the two screens to show:
 *   ui/SetupScreen.kt   where you enter your Home Assistant address and token
 *   ui/FuelScreen.kt    where you see the fuel level
 */
package com.passportpilot.app

import android.graphics.Color
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Scaffold
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import com.passportpilot.app.data.ConnectionStore
import com.passportpilot.app.ui.FuelScreen
import com.passportpilot.app.ui.SetupScreen
import com.passportpilot.app.ui.theme.PassportPilotTheme

/** An "Activity" is Android's word for an app window. This app has just this one. */
class MainActivity : ComponentActivity() {

    /** Android calls this once, when the window is being created. */
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // Draw behind the clock and navigation bar, with light icons to suit our dark background.
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
        )

        val store = ConnectionStore(applicationContext)

        // Everything inside setContent is what appears on the screen.
        setContent {
            PassportPilotTheme { // Applies the colors from ui/theme/Theme.kt
                PassportPilotApp(store)
            }
        }
    }
}

/**
 * Chooses which screen to show.
 *
 * "@Composable" marks a function that draws part of the screen. When a value made with
 * mutableStateOf changes, Android redraws the parts that use it. You never redraw by hand.
 */
@Composable
private fun PassportPilotApp(store: ConnectionStore) {
    // "remember" keeps a value while the screen is being redrawn.
    var connection by remember { mutableStateOf(store.load()) }
    var isEditing by remember { mutableStateOf(false) }

    // Scaffold is a ready-made page. innerPadding is the room taken by the clock and navigation bar.
    Scaffold(modifier = Modifier.fillMaxSize()) { innerPadding ->
        val pageModifier = Modifier
            .padding(innerPadding)
            .consumeWindowInsets(innerPadding)

        val saved = connection
        if (saved == null || isEditing) {
            SetupScreen(
                saved = saved,
                onConnected = { newConnection ->
                    store.save(newConnection)
                    connection = newConnection
                    isEditing = false
                },
                onCancel = { isEditing = false },
                onForget = {
                    store.forget()
                    connection = null
                    isEditing = false
                },
                modifier = pageModifier,
            )
        } else {
            FuelScreen(
                connection = saved,
                onEditConnection = { isEditing = true },
                modifier = pageModifier,
            )
        }
    }
}
