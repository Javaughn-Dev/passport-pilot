/*
 * FuelScreen.kt: the main page, showing the fuel level and engine status.
 *
 * This is the best file to start with if you want to change how the app looks.
 * Look for "SAFE TO CHANGE" notes.
 */
package com.passportpilot.app.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.FilterChip
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import com.passportpilot.app.PERMISSION_HELP
import com.passportpilot.app.data.Connection
import com.passportpilot.app.data.DataSource
import com.passportpilot.app.data.EngineReading
import com.passportpilot.app.data.FuelReading
import com.passportpilot.app.data.PassportStatus
import com.passportpilot.app.data.fetchStatus
import com.passportpilot.app.needsLocalNetworkPermission
import com.passportpilot.app.ui.theme.PassportPilotTheme
import com.passportpilot.app.ui.theme.SimulatedPurple
import com.passportpilot.app.ui.theme.WarningAmber
import java.util.Locale
import kotlinx.coroutines.delay

// SAFE TO CHANGE: how often the app checks Home Assistant, in milliseconds (10_000 = 10 seconds).
// The car only sends every 30 seconds, so going faster than this doesn't help.
private const val CHECK_EVERY_MILLISECONDS = 10_000L

// SAFE TO CHANGE: at or below this percentage, the gauge turns amber.
private const val LOW_FUEL_PERCENT = 15.0

/** The working part of the page: it fetches readings, then hands them to FuelPage to draw. */
@Composable
fun FuelScreen(
    connection: Connection,
    onEditConnection: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current // Knows whether the app is on screen.

    // Always starts on the real car, never on the simulated number.
    var source by rememberSaveable { mutableStateOf(DataSource.LIVE) }

    // null means "still checking". remember(source) clears the readings whenever you switch source,
    // so a simulated reading can't linger under the real car's name.
    var status by remember(source) { mutableStateOf<PassportStatus?>(null) }

    // Tapping "Refresh now" adds 1, which restarts the LaunchedEffect below.
    var refreshCount by remember { mutableIntStateOf(0) }

    // LaunchedEffect runs in the background. It restarts when anything in its ( ) changes.
    LaunchedEffect(connection, source, refreshCount) {
        // Only check while the app is visible, to save battery.
        lifecycleOwner.repeatOnLifecycle(Lifecycle.State.STARTED) {
            // Coming back to the app? Clear the old readings until there are new ones.
            status = null
            while (true) { // Repeats until you leave the page or the app.
                status = if (needsLocalNetworkPermission(context, connection.address)) {
                    PassportStatus(FuelReading.Problem(PERMISSION_HELP), EngineReading.Problem(PERMISSION_HELP))
                } else {
                    fetchStatus(connection, source)
                }
                delay(CHECK_EVERY_MILLISECONDS)
            }
        }
    }

    FuelPage(
        source = source,
        status = status,
        onSourceChange = { source = it },
        onRefresh = { refreshCount++ },
        onEditConnection = onEditConnection,
        modifier = modifier,
    )
}

/** The visible part of the page. It only draws what it is given. */
@Composable
private fun FuelPage(
    source: DataSource,
    status: PassportStatus?,
    onSourceChange: (DataSource) -> Unit,
    onRefresh: () -> Unit,
    onEditConnection: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier = modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(24.dp),
    ) {
        // SAFE TO CHANGE: the title and the line under it.
        Text("Honda Passport", style = MaterialTheme.typography.headlineLarge)
        Text("2023 EX-L", color = MaterialTheme.colorScheme.onSurfaceVariant)
        Spacer(Modifier.height(24.dp))

        // One button for each DataSource listed in data/HomeAssistant.kt.
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            DataSource.entries.forEach { choice ->
                FilterChip(
                    selected = choice == source,
                    onClick = { onSourceChange(choice) },
                    label = { Text(choice.buttonLabel) },
                )
            }
        }
        Spacer(Modifier.height(16.dp))

        // "status?.fuel" means: the fuel reading, or null while we're still checking.
        FuelCard(source, status?.fuel)
        Spacer(Modifier.height(16.dp))
        EngineCard(source, status)
        Spacer(Modifier.height(24.dp))

        Button(onClick = onRefresh, modifier = Modifier.fillMaxWidth()) { Text("Refresh now") }
        TextButton(onClick = onEditConnection, modifier = Modifier.fillMaxWidth()) {
            Text("Connection settings")
        }
    }
}

/** The card with the badge, the big number and the gauge bar. */
@Composable
private fun FuelCard(source: DataSource, reading: FuelReading?) {
    // This is a number only when there is a real reading. Otherwise it is null, never 0.
    val percent = (reading as? FuelReading.Available)?.percent

    // Simulated is purple, low fuel is amber, and everything else uses the app's main teal.
    val gaugeColor = when {
        source == DataSource.SIMULATED -> SimulatedPurple
        percent != null && percent <= LOW_FUEL_PERCENT -> WarningAmber
        else -> MaterialTheme.colorScheme.primary
    }

    // The big text. SAFE TO CHANGE: the words in quotes.
    val headline = when (reading) {
        null -> "Checking..."
        // "%.1f" means one number after the decimal point. "%%" prints a % sign.
        is FuelReading.Available -> String.format(Locale.US, "%.1f%%", reading.percent)
        FuelReading.NoCurrentReading, is FuelReading.Problem -> "Unavailable"
    }

    // The smaller explanation at the bottom. null means there's nothing to explain.
    val explanation = when (reading) {
        null -> null
        is FuelReading.Available ->
            if (source == DataSource.LIVE && reading.percent <= LOW_FUEL_PERCENT) "Fuel is low" else null
        FuelReading.NoCurrentReading -> when (source) {
            DataSource.LIVE -> "Your Passport isn't sending a reading right now."
            DataSource.SIMULATED -> "The simulator isn't running."
        }
        is FuelReading.Problem -> reading.message
    }

    Card(modifier = Modifier.fillMaxWidth()) {
        Column(modifier = Modifier.padding(24.dp)) {
            Text(source.badge, color = gaugeColor, style = MaterialTheme.typography.labelLarge)
            Spacer(Modifier.height(16.dp))
            Text("Fuel level", color = MaterialTheme.colorScheme.onSurfaceVariant)
            Text(
                headline,
                // SAFE TO CHANGE: text size. Numbers are drawn larger than words.
                fontSize = if (percent != null) 64.sp else 36.sp,
                lineHeight = 72.sp,
                fontWeight = FontWeight.SemiBold,
            )
            Spacer(Modifier.height(16.dp))

            // The bar is only drawn for a real reading, so "Unavailable" can't look like an empty tank.
            if (percent != null) {
                LinearProgressIndicator(
                    // The bar expects 0.0 to 1.0, so divide the percentage by 100.
                    progress = { (percent / 100).toFloat() },
                    color = gaugeColor,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(12.dp),
                )
            }
            explanation?.let {
                Spacer(Modifier.height(12.dp))
                Text(it, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
}

/** The smaller card that says whether the engine is running. */
@Composable
private fun EngineCard(source: DataSource, status: PassportStatus?) {
    val engine = status?.engine

    // SAFE TO CHANGE: the words in quotes.
    val headline = when (engine) {
        null -> "Checking..."
        EngineReading.Running -> "Running"
        EngineReading.Off -> "Off"
        EngineReading.NoCurrentReading, is EngineReading.Problem -> "Unavailable"
    }

    // Color is only used for a running engine. It matches the fuel card: purple means simulated.
    val headlineColor = when {
        engine != EngineReading.Running -> MaterialTheme.colorScheme.onSurface
        source == DataSource.SIMULATED -> SimulatedPurple
        else -> MaterialTheme.colorScheme.primary
    }

    // Usually the fuel card has already explained what's wrong, so don't say it twice.
    val fuelProblem = (status?.fuel as? FuelReading.Problem)?.message
    val engineProblem = (engine as? EngineReading.Problem)?.message
    val explanation = engineProblem.takeIf { fuelProblem == null }

    Card(modifier = Modifier.fillMaxWidth()) {
        Column(modifier = Modifier.padding(24.dp)) {
            Text(
                // Repeat the "simulated" warning here, so this card is clear on its own too.
                if (source == DataSource.SIMULATED) "Engine (simulated)" else "Engine",
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Text(
                headline,
                color = headlineColor,
                style = MaterialTheme.typography.headlineMedium,
                fontWeight = FontWeight.SemiBold,
            )
            explanation?.let {
                Spacer(Modifier.height(12.dp))
                Text(it, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
}

// Previews appear inside Android Studio (choose "Split" at the top right of the editor), so you
// can see design changes without a phone. They use made-up numbers and are never shown in the app.

@Preview
@Composable
private fun AvailablePreview() =
    PreviewPage(DataSource.LIVE, FuelReading.Available(28.6), EngineReading.Running)

@Preview
@Composable
private fun UnavailablePreview() =
    PreviewPage(DataSource.LIVE, FuelReading.NoCurrentReading, EngineReading.NoCurrentReading)

@Preview
@Composable
private fun SimulatedPreview() =
    PreviewPage(DataSource.SIMULATED, FuelReading.Available(62.0), EngineReading.Off)

@Composable
private fun PreviewPage(source: DataSource, fuel: FuelReading, engine: EngineReading) {
    PassportPilotTheme {
        androidx.compose.material3.Surface {
            FuelPage(source, PassportStatus(fuel, engine), onSourceChange = {}, onRefresh = {}, onEditConnection = {})
        }
    }
}
