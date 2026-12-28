/*
 * HomeAssistant.kt: asks Home Assistant for the fuel level and engine status.
 * Doors.kt uses it to ask about the doors and lock.
 *
 * THE BIG PICTURE
 *   Passport -> ESP32 -> Home Assistant -> (this file) -> your phone screen
 *
 * This file only READS. Nothing in it can control the car or change Home Assistant.
 *
 * HOW TO READ KOTLIN (the language used in this app)
 *   val   = a named value that never changes
 *   var   = a named value that can change
 *   fun   = a function: a named set of steps you can run
 *   ?     = "this might be empty". String? is either some text or nothing (null).
 *   //    = a comment. The phone ignores it. So is anything between slash-star marks, like this.
 */
package com.passportpilot.app.data

// "import" lines borrow tools that Android and Kotlin already provide.
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URI
import java.net.URISyntaxException
import java.net.URL
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.withContext
import org.json.JSONException
import org.json.JSONObject

/**
 * The two places readings can come from. They are kept separate on purpose,
 * so a practice number can never be mistaken for the real car.
 *
 * SAFE TO CHANGE: the text in quotes for buttonLabel and badge (what you see on screen).
 * CHANGE WITH CARE: each EntityId must exactly match the sensor's "Entity ID" in Home Assistant.
 */
enum class DataSource(
    val fuelEntityId: String,
    val engineEntityId: String,
    val bodyEntityStart: String, // The door and lock names start with this. Doors.kt adds the rest.
    val buttonLabel: String,
    val badge: String,
) {
    LIVE(
        fuelEntityId = "sensor.passport_fuel",
        engineEntityId = "binary_sensor.passport_engine",
        bodyEntityStart = "binary_sensor.passport_",
        buttonLabel = "My Passport",
        badge = "Sensor",
    ),
    SIMULATED(
        fuelEntityId = "sensor.passport_simulated_fuel",
        engineEntityId = "binary_sensor.passport_simulated_engine",
        bodyEntityStart = "binary_sensor.passport_simulated_",
        buttonLabel = "Simulated",
        badge = "Simulated",
    ),
}

/**
 * Every possible answer to "how much fuel is there?"
 *
 * "sealed" means these three are the only options, so the screen has to handle all of them.
 */
sealed interface FuelReading {
    /** A real number, for example 28.6. */
    data class Available(val percent: Double) : FuelReading

    /** Home Assistant answered, but has no up-to-date number. Normal when the car isn't sending. */
    data object NoCurrentReading : FuelReading

    /** Something went wrong. The message explains it in plain words. */
    data class Problem(val message: String) : FuelReading
}

/** Every possible answer to "is the engine running?" */
sealed interface EngineReading {
    data object Running : EngineReading

    /** The car answered, and the engine isn't turning. */
    data object Off : EngineReading

    /** No up-to-date answer. This is NOT the same as Off: the engine could be running. */
    data object NoCurrentReading : EngineReading

    data class Problem(val message: String) : EngineReading
}

/** One complete set of readings, taken at the same time. */
data class PassportStatus(
    val fuel: FuelReading,
    val engine: EngineReading,
    val body: BodyStatus = BodyStatus(), // Doors and lock. Starts as "nothing known".
)

/** What came back when we asked Home Assistant about one sensor. */
internal sealed interface Reply {
    data class Answer(val json: String) : Reply
    data class Problem(val message: String) : Reply
}

// How long to wait for Home Assistant before giving up. 1000 milliseconds = 1 second.
private const val TIMEOUT_MILLISECONDS = 8_000

private const val NOT_HOME_ASSISTANT =
    "That address answered, but not like Home Assistant. Check the address."

/**
 * Asks for everything: fuel, engine, doors and lock.
 *
 * "suspend" means this can take a while, so it waits in the background and the screen never freezes.
 */
suspend fun fetchStatus(connection: Connection, source: DataSource): PassportStatus = coroutineScope {
    // "async" starts a question without waiting, so all are asked at once.
    // "await" then waits for each answer.
    val fuel = async { fetchFuel(connection, source) }
    val engine = async { fetchEngine(connection, source) }
    val body = async { fetchBody(connection, source) }
    PassportStatus(fuel.await(), engine.await(), body.await())
}

/** Asks for the fuel level only. */
suspend fun fetchFuel(connection: Connection, source: DataSource): FuelReading =
    when (val reply = askHomeAssistant(connection, source.fuelEntityId)) {
        is Reply.Problem -> FuelReading.Problem(reply.message)
        is Reply.Answer -> try {
            parseFuelReading(reply.json)
        } catch (_: JSONException) {
            FuelReading.Problem(NOT_HOME_ASSISTANT)
        }
    }

/** Asks for the engine status only. */
suspend fun fetchEngine(connection: Connection, source: DataSource): EngineReading =
    when (val reply = askHomeAssistant(connection, source.engineEntityId)) {
        is Reply.Problem -> EngineReading.Problem(reply.message)
        is Reply.Answer -> try {
            parseEngineReading(reply.json)
        } catch (_: JSONException) {
            EngineReading.Problem(NOT_HOME_ASSISTANT)
        }
    }

/** Sends one read-only question to Home Assistant about one sensor. */
internal suspend fun askHomeAssistant(connection: Connection, entityId: String): Reply =
    // Dispatchers.IO is Android's background lane for slow work such as network requests.
    withContext(Dispatchers.IO) {
        // Example of the finished address: http://192.168.1.50/api/states/sensor.passport_fuel
        val url = URL("${connection.address}/api/states/$entityId")
        val request = url.openConnection() as HttpURLConnection
        try {
            request.requestMethod = "GET" // GET means "read". It never changes anything.
            request.connectTimeout = TIMEOUT_MILLISECONDS
            request.readTimeout = TIMEOUT_MILLISECONDS
            request.useCaches = false // Always ask for a new answer, never reuse an old one.

            // Don't follow a redirect to another address, because that could hand it your token.
            request.instanceFollowRedirects = false

            // This is how the app proves it is allowed in. "Bearer" is the wording Home Assistant expects.
            request.setRequestProperty("Authorization", "Bearer ${connection.token}")

            // Every web server replies with a number. 200 means OK, and 404 means "not found".
            when (val code = request.responseCode) {
                200 -> Reply.Answer(request.inputStream.bufferedReader().use { it.readText() })
                401 -> Reply.Problem("Home Assistant didn't accept the token. Create a new one and enter it again.")
                403 -> Reply.Problem("Home Assistant is blocking this phone. Check its notifications for a login warning.")
                404 -> Reply.Problem("Home Assistant has no sensor called $entityId.")
                else -> Reply.Problem("Home Assistant gave an unexpected reply (code $code). Check the address.")
            }
        } catch (_: IOException) {
            // IOException covers network trouble: wrong address, no Wi-Fi, or no answer in time.
            Reply.Problem("Can't reach Home Assistant. Check that the phone is on your home Wi-Fi.")
        } finally {
            // "finally" always runs, whether it worked or not. It hangs up the connection.
            request.disconnect()
        }
    }

/**
 * Turns Home Assistant's reply into a FuelReading.
 *
 * The reply is text in a format called JSON. It looks like this:
 *   {"state": "28.6", "attributes": {"unit_of_measurement": "%"}}
 *
 * SAFETY RULE: anything that isn't clearly a percentage from 0 to 100 becomes "no current reading".
 * It must never become 0, because 0 means an empty tank.
 */
fun parseFuelReading(json: String): FuelReading {
    val reply = JSONObject(json)
    val state = reply.getString("state")
    val unit = reply.optJSONObject("attributes")?.optString("unit_of_measurement").orEmpty()

    // This pattern means: digits, then optionally a dot and more digits. "unavailable" doesn't fit it.
    val looksLikeANumber = Regex("""\d+(\.\d+)?""").matches(state)
    if (!looksLikeANumber || unit != "%") return FuelReading.NoCurrentReading

    val percent = state.toDouble()
    return if (percent in 0.0..100.0) FuelReading.Available(percent) else FuelReading.NoCurrentReading
}

/**
 * Turns Home Assistant's reply into an EngineReading.
 *
 * SAFETY RULE: only an exact "off" counts as Off. Anything unclear becomes "no current reading",
 * so the app never claims the engine is off when it doesn't know.
 */
fun parseEngineReading(json: String): EngineReading =
    when (JSONObject(json).getString("state")) {
        "on" -> EngineReading.Running
        "off" -> EngineReading.Off
        else -> EngineReading.NoCurrentReading
    }

/**
 * Tidies the address you type in, and checks that it is safe to use.
 *
 * Examples:
 *   "192.168.1.50"                     becomes "http://192.168.1.50"
 *   "http://192.168.1.50/lovelace/0"   becomes "http://192.168.1.50"
 *
 * If the address can't be used, it "throws" an IllegalArgumentException. That stops this function
 * and passes the message to the setup screen, which shows it to you.
 */
fun cleanAddress(typed: String): String {
    val text = typed.trim()
    require(text.isNotEmpty()) { "Enter your Home Assistant address." }

    val withScheme = if ("://" in text) text else "http://$text"
    val parts = try {
        URI(withScheme)
    } catch (_: URISyntaxException) {
        throw IllegalArgumentException("That address doesn't look right. Example: http://192.168.1.50")
    }

    val scheme = parts.scheme.lowercase()
    val host = parts.host?.lowercase()
    require(host != null && (scheme == "http" || scheme == "https") && parts.userInfo == null) {
        "That address doesn't look right. Example: http://192.168.1.50"
    }

    // http:// is not encrypted, so others could read the token along the way. That's only
    // accepted inside your own home network. Anywhere else, the address must use https://
    require(scheme == "https" || isHomeNetworkHost(host)) {
        "For an address outside your home network, use https:// to protect your token."
    }

    // A port is the optional number after a colon, such as :8123. It is -1 when there isn't one.
    val port = if (parts.port == -1) "" else ":${parts.port}"
    return "$scheme://$host$port"
}

/** True when the address belongs to a home network rather than the public internet. */
fun isHomeNetworkHost(host: String): Boolean {
    // Names such as "homeassistant" or "homeassistant.local" only work at home.
    if (host.endsWith(".local") || Regex("[a-z][a-z0-9-]*").matches(host)) return true

    // Otherwise expect four numbers with dots between them, such as 192.168.1.50
    val numbers = host.split(".").map { it.toIntOrNull() ?: return false }
    if (numbers.size != 4 || numbers.any { it !in 0..255 }) return false

    // These ranges are reserved worldwide for private networks.
    return numbers[0] == 10 ||
        (numbers[0] == 192 && numbers[1] == 168) ||
        (numbers[0] == 172 && numbers[1] in 16..31) ||
        numbers[0] == 127 // 127.x.x.x always means "this same device".
}
