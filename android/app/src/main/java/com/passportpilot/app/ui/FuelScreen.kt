/*
 * FuelScreen.kt: the main page, showing the fuel level, engine, doors and lock.
 *
 * This is the best file to start with if you want to change how the app looks.
 * Look for "SAFE TO CHANGE" notes.
 */
package com.passportpilot.app.ui

import androidx.annotation.DrawableRes
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import com.passportpilot.app.PERMISSION_HELP
import com.passportpilot.app.R
import com.passportpilot.app.data.BodyStatus
import com.passportpilot.app.data.Connection
import com.passportpilot.app.data.DataSource
import com.passportpilot.app.data.Door
import com.passportpilot.app.data.EngineReading
import com.passportpilot.app.data.FuelReading
import com.passportpilot.app.data.PassportStatus
import com.passportpilot.app.data.fetchStatus
import com.passportpilot.app.needsLocalNetworkPermission
import com.passportpilot.app.ui.theme.CardBackground
import com.passportpilot.app.ui.theme.CardOutline
import com.passportpilot.app.ui.theme.DeepTeal
import com.passportpilot.app.ui.theme.PassportPilotTheme
import com.passportpilot.app.ui.theme.SimulatedPurple
import com.passportpilot.app.ui.theme.StudioFloor
import com.passportpilot.app.ui.theme.StudioTop
import com.passportpilot.app.ui.theme.StudioWall
import com.passportpilot.app.ui.theme.Teal
import com.passportpilot.app.ui.theme.WarningAmber
import com.passportpilot.app.ui.theme.WarningOrange
import java.util.Locale
import kotlinx.coroutines.delay

// SAFE TO CHANGE: how often the app checks Home Assistant, in milliseconds (3_000 = 3 seconds).
// Short, so that a door moves on screen soon after the real one. It only checks while the app is open.
private const val CHECK_EVERY_MILLISECONDS = 3_000L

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

    // Pulling down adds 1, which restarts the LaunchedEffect below and checks straight away.
    var refreshCount by remember { mutableIntStateOf(0) }
    var isRefreshing by remember { mutableStateOf(false) } // True while the spinner is showing.

    // LaunchedEffect runs in the background. It restarts when anything in its ( ) changes.
    LaunchedEffect(connection, source, refreshCount) {
        var keepOnScreen = isRefreshing // After a pull, leave the readings up until new ones arrive.

        // Only check while the app is visible, to save battery.
        lifecycleOwner.repeatOnLifecycle(Lifecycle.State.STARTED) {
            // Coming back to the app? Clear the old readings until there are new ones.
            if (!keepOnScreen) status = null
            keepOnScreen = false
            while (true) { // Repeats until you leave the page or the app.
                status = if (needsLocalNetworkPermission(context, connection.address)) {
                    PassportStatus(FuelReading.Problem(PERMISSION_HELP), EngineReading.Problem(PERMISSION_HELP))
                } else {
                    fetchStatus(connection, source)
                }
                isRefreshing = false
                delay(CHECK_EVERY_MILLISECONDS)
            }
        }
    }

    FuelPage(
        source = source,
        status = status,
        isRefreshing = isRefreshing,
        onSourceChange = { source = it },
        onRefresh = {
            isRefreshing = true
            refreshCount++
        },
        onEditConnection = onEditConnection,
        modifier = modifier,
    )
}

/** The visible part of the page. It only draws what it is given. */
@OptIn(ExperimentalMaterial3Api::class) // Pull-to-refresh is a newer Android feature.
@Composable
private fun FuelPage(
    source: DataSource,
    status: PassportStatus?,
    isRefreshing: Boolean,
    onSourceChange: (DataSource) -> Unit,
    onRefresh: () -> Unit,
    onEditConnection: () -> Unit,
    modifier: Modifier = Modifier,
) {
    // Pulling down anywhere inside this box runs onRefresh and shows a spinner.
    PullToRefreshBox(
        isRefreshing = isRefreshing,
        onRefresh = onRefresh,
        modifier = modifier.fillMaxSize(),
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(16.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            PassportCard(source, status)
            Spacer(Modifier.height(16.dp))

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
            TextButton(onClick = onEditConnection) { Text("Connection settings") }
        }
    }
}

/** The big card, styled like the one on your Home Assistant dashboard. */
@Composable
private fun PassportCard(source: DataSource, status: PassportStatus?) {
    Surface(
        shape = RoundedCornerShape(22.dp), // SAFE TO CHANGE: how round the corners are.
        color = CardBackground,
        border = BorderStroke(1.dp, CardOutline),
        modifier = Modifier
            .fillMaxWidth()
            .widthIn(max = 640.dp), // Stops the card getting too wide on a tablet.
    ) {
        Column {
            // The showroom: a top-to-bottom color blend with the title and car on it.
            Column(
                Modifier.background(
                    Brush.verticalGradient(
                        0f to StudioTop,
                        0.55f to StudioWall,
                        1f to StudioFloor,
                    ),
                ),
            ) {
                CardHeader(source)
                // A Box stacks things on top of each other: the car, then the "?" badge.
                Box {
                    CarView(
                        engine = status?.engine, // Makes the car tremble, sit still or go dim.
                        body = status?.body, // Opens and closes the doors.
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(256.dp), // SAFE TO CHANGE: how tall the car area is.
                    )
                    when (status?.engine) {
                        EngineReading.NoCurrentReading, is EngineReading.Problem ->
                            UnknownBadge(Modifier.align(Alignment.TopCenter).padding(top = 12.dp))
                        else -> {} // We know, or are still checking, so there's no badge.
                    }
                }
            }
            HorizontalDivider(color = CardOutline)
            // "status?.fuel" means: the fuel reading, or null while we're still checking.
            FuelSection(source, status?.fuel)
            HorizontalDivider(color = CardOutline)
            EngineSection(source, status)
            HorizontalDivider(color = CardOutline)
            BodySection(source, status?.body)
        }
    }
}

/**
 * The honesty rule: when the car hasn't told us something, say so instead of guessing.
 * This badge sits over the dimmed car while the engine status is unknown.
 */
@Composable
private fun UnknownBadge(modifier: Modifier = Modifier) {
    Text(
        "?  Engine status unknown", // SAFE TO CHANGE: the words in quotes.
        color = MaterialTheme.colorScheme.onSurface,
        fontSize = 13.sp,
        fontWeight = FontWeight.Medium,
        modifier = modifier
            .background(CardBackground.copy(alpha = 0.85f), CircleShape)
            .border(1.dp, CardOutline, CircleShape)
            .padding(horizontal = 14.dp, vertical = 6.dp),
    )
}

/** The badge, the car's name, and the label saying where the readings come from. */
@Composable
private fun CardHeader(source: DataSource) {
    Row(
        modifier = Modifier.padding(start = 20.dp, top = 20.dp, end = 20.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Image(painterResource(R.drawable.honda_badge), contentDescription = null, Modifier.width(42.dp))
        Spacer(Modifier.width(12.dp))
        // weight(1f) gives the title all the room left over by the badge and label.
        Column(Modifier.weight(1f)) {
            // SAFE TO CHANGE: the title and the line under it.
            Text("Honda Passport", fontSize = 20.sp, fontWeight = FontWeight.SemiBold)
            Text(
                "2023 EX-L · Platinum White Pearl",
                fontSize = 12.sp,
                lineHeight = 16.sp,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        Spacer(Modifier.width(8.dp))

        // Purple means simulated, so practice data always stands out from the real car.
        val labelColor = if (source == DataSource.SIMULATED) SimulatedPurple else Teal
        Text(
            "● ${source.badge}",
            color = labelColor,
            fontSize = 12.sp,
            fontWeight = FontWeight.Medium,
            modifier = Modifier
                .background(labelColor.copy(alpha = 0.1f), CircleShape)
                .border(1.dp, labelColor.copy(alpha = 0.3f), CircleShape)
                .padding(horizontal = 10.dp, vertical = 4.dp),
        )
    }
}

/** The fuel level: an icon, the big number and the gauge. */
@Composable
private fun FuelSection(source: DataSource, reading: FuelReading?) {
    // This is a number only when there is a real reading. Otherwise it is null, never 0.
    val percent = (reading as? FuelReading.Available)?.percent
    val isLow = percent != null && percent <= LOW_FUEL_PERCENT

    val mainColor = when {
        percent == null -> MaterialTheme.colorScheme.onSurfaceVariant
        isLow -> WarningAmber
        else -> Teal
    }

    // The smaller explanation at the bottom. null means there's nothing to explain.
    // SAFE TO CHANGE: the words in quotes.
    val explanation = when (reading) {
        null -> null
        is FuelReading.Available -> if (isLow) "Fuel is low" else null
        FuelReading.NoCurrentReading -> when (source) {
            DataSource.LIVE -> "Your Passport isn't sending a reading right now."
            DataSource.SIMULATED -> "The simulator isn't running."
        }
        is FuelReading.Problem -> reading.message
    }

    Column(Modifier.padding(20.dp)) {
        InfoRow(icon = R.drawable.ic_fuel, iconColor = mainColor, label = "Fuel level") {
            if (percent != null) {
                // "%.1f" keeps one number after the decimal point. A ".0" ending is dropped,
                // so 62.0 is shown as 62.
                val number = String.format(Locale.US, "%.1f", percent).removeSuffix(".0")
                Text(
                    // Joins two styles in one line: a big number and a smaller colored % sign.
                    buildAnnotatedString {
                        append(number)
                        withStyle(SpanStyle(color = mainColor, fontSize = 24.sp)) { append("%") }
                    },
                    fontSize = 40.sp, // SAFE TO CHANGE: size of the big number.
                    lineHeight = 44.sp,
                    fontWeight = FontWeight.SemiBold,
                )
            } else {
                StatusWord(if (reading == null) "Checking..." else "Unavailable", mainColor)
            }
        }
        Spacer(Modifier.height(14.dp))
        FuelGauge(
            percent = percent,
            startColor = if (isLow) WarningOrange else DeepTeal,
            endColor = if (isLow) WarningAmber else Teal,
        )
        Explanation(explanation)
    }
}

/** The line that says whether the engine is running. */
@Composable
private fun EngineSection(source: DataSource, status: PassportStatus?) {
    val engine = status?.engine

    // SAFE TO CHANGE: the words in quotes.
    val word = when (engine) {
        null -> "Checking..."
        EngineReading.Running -> "Running"
        EngineReading.Off -> "Off"
        EngineReading.NoCurrentReading, is EngineReading.Problem -> "Unavailable"
    }
    val color = when (engine) {
        EngineReading.Running -> Teal
        EngineReading.Off -> MaterialTheme.colorScheme.onSurface
        else -> MaterialTheme.colorScheme.onSurfaceVariant
    }

    // Usually the fuel section has already explained what's wrong, so don't say it twice.
    val fuelProblem = (status?.fuel as? FuelReading.Problem)?.message
    val engineProblem = (engine as? EngineReading.Problem)?.message

    Column(Modifier.padding(20.dp)) {
        InfoRow(
            icon = R.drawable.ic_engine,
            iconColor = color,
            // Repeat the "simulated" warning here, so this line is clear on its own too.
            label = if (source == DataSource.SIMULATED) "Engine (simulated)" else "Engine",
        ) {
            StatusWord(word, color)
        }
        Explanation(engineProblem.takeIf { fuelProblem == null })
    }
}

/** The two lines for the doors and the lock. Amber means something is open or unlocked. */
@Composable
private fun BodySection(source: DataSource, body: BodyStatus?) {
    val unknownColor = MaterialTheme.colorScheme.onSurfaceVariant
    val simulated = if (source == DataSource.SIMULATED) " (simulated)" else ""
    val anyOpen = body?.openNames.orEmpty().isNotEmpty()

    Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(20.dp)) {
        Column {
            val color = when {
                anyOpen -> WarningAmber
                body?.allKnown == true -> MaterialTheme.colorScheme.onSurface
                else -> unknownColor
            }
            InfoRow(icon = R.drawable.ic_door, iconColor = color, label = "Doors$simulated") {
                StatusWord(body?.doorWord() ?: "Checking...", color)
            }
            // SAFE TO CHANGE: the words in quotes.
            Explanation(
                when {
                    body == null -> null
                    anyOpen && !body.allKnown ->
                        body.openNames.joinToString(", ") + ". Some doors aren't reporting."
                    body.openNames.size > 1 -> body.openNames.joinToString(", ")
                    else -> null
                },
            )
        }
        val color = when (body?.locked) {
            true -> Teal
            false -> WarningAmber
            null -> unknownColor
        }
        InfoRow(icon = R.drawable.ic_lock, iconColor = color, label = "Lock$simulated") {
            StatusWord(body?.lockWord() ?: "Checking...", color)
        }
    }
}

// ---- Small pieces shared by the sections above ----

/** One line with an icon and label on the left, and "value" on the right. */
@Composable
private fun InfoRow(
    @DrawableRes icon: Int,
    iconColor: Color,
    label: String,
    value: @Composable () -> Unit,
) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Icon(painterResource(icon), contentDescription = null, tint = iconColor)
        Spacer(Modifier.width(10.dp))
        Text(label, fontSize = 17.sp, fontWeight = FontWeight.Medium, modifier = Modifier.weight(1f))
        value()
    }
}

/** A single status word, such as "Running" or "Unavailable". */
@Composable
private fun StatusWord(word: String, color: Color) {
    Text(word, color = color, fontSize = 20.sp, fontWeight = FontWeight.SemiBold)
}

/** A smaller explanation. Draws nothing when there's nothing to say. */
@Composable
private fun Explanation(text: String?) {
    if (text == null) return
    Spacer(Modifier.height(12.dp))
    Text(text, color = MaterialTheme.colorScheme.onSurfaceVariant)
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
    PreviewPage(
        DataSource.SIMULATED, FuelReading.Available(62.0), EngineReading.Off,
        BodyStatus(Door.entries.associateWith { it == Door.DRIVER }, locked = false),
    )

@Composable
private fun PreviewPage(
    source: DataSource,
    fuel: FuelReading,
    engine: EngineReading,
    body: BodyStatus = BodyStatus(),
) {
    PassportPilotTheme {
        Surface {
            FuelPage(
                source, PassportStatus(fuel, engine, body), isRefreshing = false,
                onSourceChange = {}, onRefresh = {}, onEditConnection = {},
            )
        }
    }
}
