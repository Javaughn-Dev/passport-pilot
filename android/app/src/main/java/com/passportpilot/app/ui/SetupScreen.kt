/*
 * SetupScreen.kt: the page where you connect the app to Home Assistant.
 *
 * It tests the connection first, and only saves the address and token if the test works.
 *
 * LAYOUT WORDS YOU'LL SEE
 *   Column    = stack things from top to bottom
 *   Spacer    = an empty gap
 *   Modifier  = extra instructions such as size and spacing
 *   dp        = a unit of distance that looks the same on every phone
 */
package com.passportpilot.app.ui

import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import com.passportpilot.app.LOCAL_NETWORK_PERMISSION
import com.passportpilot.app.PERMISSION_HELP
import com.passportpilot.app.data.Connection
import com.passportpilot.app.data.DataSource
import com.passportpilot.app.data.FuelReading
import com.passportpilot.app.data.cleanAddress
import com.passportpilot.app.data.fetchFuel
import com.passportpilot.app.needsLocalNetworkPermission
import kotlinx.coroutines.launch

/**
 * saved        the connection already stored, or null the first time
 * onConnected  what to do after a successful test
 * onCancel     what to do when you go back without changing anything
 * onForget     what to do when you delete the saved connection
 */
@Composable
fun SetupScreen(
    saved: Connection?,
    onConnected: (Connection) -> Unit,
    onCancel: () -> Unit,
    onForget: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current

    // The scope lets a button start background work, such as contacting Home Assistant.
    val scope = rememberCoroutineScope()

    // rememberSaveable also survives turning the phone sideways.
    var address by rememberSaveable { mutableStateOf(saved?.address.orEmpty()) }

    // The token deliberately uses plain "remember", so Android never stores an unencrypted copy.
    // If you turn the phone before connecting, you'll need to paste it again.
    var token by remember { mutableStateOf("") }

    var message by remember { mutableStateOf<String?>(null) } // The error to show, if any.
    var isTesting by remember { mutableStateOf(false) } // True while we wait for an answer.

    /** Asks Home Assistant for the fuel sensor. Any proper answer proves the connection works. */
    fun testAndSave(connection: Connection) {
        isTesting = true
        scope.launch {
            val result = fetchFuel(connection, DataSource.LIVE)
            isTesting = false
            if (result is FuelReading.Problem) {
                message = result.message
            } else {
                // "No current reading" is fine here. It only means the car isn't sending right now.
                onConnected(connection)
            }
        }
    }

    /** Checks what was typed. Returns null, and shows why, if something needs fixing. */
    fun readForm(): Connection? {
        message = null
        return try {
            val goodAddress = cleanAddress(address)
            // Copying a token can pick up spaces or line breaks, so remove them.
            // Left blank, the app keeps the token it already has, but only for the same address.
            // A token should never be sent to a new address without you entering it again.
            val typedToken = token.filterNot { it.isWhitespace() }
            val goodToken = typedToken.ifEmpty {
                if (goodAddress == saved?.address) saved.token else ""
            }
            require(goodToken.isNotEmpty()) { "Paste your Home Assistant access token." }
            require(goodToken.all { it in '!'..'~' }) { "That token has unexpected characters. Copy it again." }
            Connection(goodAddress, goodToken)
        } catch (problem: IllegalArgumentException) {
            message = problem.message
            null
        }
    }

    // This shows Android's own permission pop-up, then runs the steps in { } with your answer.
    val askPermission = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission(),
    ) { wasAllowed ->
        if (wasAllowed) readForm()?.let { testAndSave(it) } else message = PERMISSION_HELP
    }

    // When editing, the phone's Back gesture returns to the fuel screen instead of closing the app.
    BackHandler(enabled = saved != null) { onCancel() }

    // ---- What you see on the page starts here ----
    Column(
        modifier = modifier
            .fillMaxSize()
            .imePadding() // Makes room for the keyboard.
            .verticalScroll(rememberScrollState())
            .padding(24.dp),
    ) {
        Text("Connect to Home Assistant", style = MaterialTheme.typography.headlineMedium)
        Spacer(Modifier.height(12.dp))
        Text(
            "Passport Pilot reads your fuel level and engine status from Home Assistant. It can't control your car.",
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Spacer(Modifier.height(24.dp))

        OutlinedTextField(
            value = address,
            onValueChange = { address = it }, // "it" is the new text each time you type.
            label = { Text("Home Assistant address") },
            placeholder = { Text("http://192.168.1.50") },
            singleLine = true,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri),
            modifier = Modifier.fillMaxWidth(),
        )
        Spacer(Modifier.height(16.dp))

        OutlinedTextField(
            value = token,
            onValueChange = { token = it },
            label = { Text("Access token") },
            supportingText = {
                Text(
                    if (saved == null) {
                        "In Home Assistant: your name > Security > Long-lived access tokens"
                    } else {
                        "Leave blank to keep the saved token"
                    },
                )
            },
            singleLine = true,
            visualTransformation = PasswordVisualTransformation(), // Shows dots instead of the token.
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
            modifier = Modifier.fillMaxWidth(),
        )

        // Only drawn when there is a message to show.
        message?.let {
            Spacer(Modifier.height(16.dp))
            Text(it, color = MaterialTheme.colorScheme.error)
        }
        Spacer(Modifier.height(24.dp))

        Button(
            onClick = {
                readForm()?.let { connection ->
                    if (needsLocalNetworkPermission(context, connection.address)) {
                        askPermission.launch(LOCAL_NETWORK_PERMISSION)
                    } else {
                        testAndSave(connection)
                    }
                }
            },
            enabled = !isTesting, // Stops a second tap while the first is still working.
            modifier = Modifier.fillMaxWidth(),
        ) {
            Text(if (isTesting) "Connecting..." else "Test and save")
        }

        // These two buttons only make sense once something has been saved.
        if (saved != null) {
            TextButton(onClick = onCancel, modifier = Modifier.fillMaxWidth()) { Text("Cancel") }
            TextButton(onClick = onForget, modifier = Modifier.fillMaxWidth()) {
                Text("Forget this connection", color = MaterialTheme.colorScheme.error)
            }
        }
    }
}
