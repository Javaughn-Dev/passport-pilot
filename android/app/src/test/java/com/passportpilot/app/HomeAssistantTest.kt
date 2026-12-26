/*
 * HomeAssistantTest.kt: automatic checks for the most important rules in HomeAssistant.kt.
 *
 * These run on the laptop, not the phone, and never contact your car or Home Assistant.
 * If you change HomeAssistant.kt, run them again: right-click this file in Android Studio
 * and choose "Run". Green means the rules still hold.
 *
 * assertEquals(expected, actual) fails the test when the two values are different.
 */
package com.passportpilot.app

import com.passportpilot.app.data.Connection
import com.passportpilot.app.data.DataSource
import com.passportpilot.app.data.EngineReading
import com.passportpilot.app.data.FuelReading
import com.passportpilot.app.data.cleanAddress
import com.passportpilot.app.data.fetchEngine
import com.passportpilot.app.data.fetchFuel
import com.passportpilot.app.data.isHomeNetworkHost
import com.passportpilot.app.data.parseEngineReading
import com.passportpilot.app.data.parseFuelReading
import java.net.InetAddress
import java.net.ServerSocket
import kotlin.concurrent.thread
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class HomeAssistantTest {

    /** Builds a pretend Home Assistant reply. */
    private fun reply(state: String, unit: String = "%") =
        """{"state":"$state","attributes":{"unit_of_measurement":"$unit"}}"""

    @Test
    fun realPercentagesAreShown() {
        assertEquals(FuelReading.Available(28.6), parseFuelReading(reply("28.6")))
        assertEquals(FuelReading.Available(100.0), parseFuelReading(reply("100")))
        // A true zero is an empty tank, so it must be shown.
        assertEquals(FuelReading.Available(0.0), parseFuelReading(reply("0.0")))
    }

    @Test
    fun missingOrStrangeValuesNeverBecomeANumber() {
        for (state in listOf("unavailable", "unknown", "", "-1", "101", "NaN", "1e1", "28,6")) {
            assertEquals(state, FuelReading.NoCurrentReading, parseFuelReading(reply(state)))
        }
        // Gallons are not a percentage.
        assertEquals(FuelReading.NoCurrentReading, parseFuelReading(reply("12", unit = "gal")))
    }

    @Test
    fun addressesAreTidied() {
        assertEquals("http://192.168.1.50", cleanAddress(" 192.168.1.50 "))
        assertEquals("http://192.168.1.50", cleanAddress("http://192.168.1.50/lovelace/0?edit=1"))
        assertEquals("http://homeassistant.local:8123", cleanAddress("HTTP://HomeAssistant.local:8123/"))
        assertEquals("https://example.com", cleanAddress("https://example.com/"))
    }

    @Test
    fun unsafeOrBrokenAddressesAreRefused() {
        val bad = listOf(
            "", "http://", "http://two words", "ftp://192.168.1.50", "http://name:pass@192.168.1.50",
            // Unencrypted addresses outside the home would expose the token.
            "http://example.com", "example.com", "http://8.8.8.8", "http://192.168.1.50.example.com",
        )
        for (address in bad) {
            assertThrows(address, IllegalArgumentException::class.java) { cleanAddress(address) }
        }
    }

    @Test
    fun homeNetworksAreRecognized() {
        for (host in listOf("10.0.0.5", "172.16.0.1", "172.31.9.9", "192.168.10.1", "homeassistant")) {
            assertTrue(host, isHomeNetworkHost(host))
        }
        for (host in listOf("172.32.0.1", "192.169.1.1", "11.0.0.1", "192.168.1", "192.168.1.999", "a.com")) {
            assertFalse(host, isHomeNetworkHost(host))
        }
    }

    @Test
    fun engineIsOnlyOffWhenHomeAssistantSaysOff() {
        assertEquals(EngineReading.Running, parseEngineReading(reply("on")))
        assertEquals(EngineReading.Off, parseEngineReading(reply("off")))
        for (state in listOf("unavailable", "unknown", "", "0", "OFF?")) {
            assertEquals(state, EngineReading.NoCurrentReading, parseEngineReading(reply(state)))
        }
    }

    /**
     * Starts a tiny pretend web server, sends it one request, and returns two things:
     * the request it received, and what the app made of its answer.
     * "ask" is the question to send, such as fetchFuel or fetchEngine.
     */
    private fun <T> askPretendServer(
        status: String,
        body: String,
        ask: suspend (Connection) -> T,
    ): Pair<String, T> =
        ServerSocket(0, 1, InetAddress.getByName("127.0.0.1")).use { server ->
            var received = ""
            val worker = thread {
                server.accept().use { socket ->
                    val lines = socket.getInputStream().bufferedReader()
                    received = generateSequence { lines.readLine() }.takeWhile { it.isNotEmpty() }.joinToString("\n")
                    socket.getOutputStream().write(
                        "HTTP/1.1 $status\r\nContent-Length: ${body.length}\r\nConnection: close\r\n\r\n$body".toByteArray(),
                    )
                }
            }
            val connection = Connection("http://127.0.0.1:${server.localPort}", "pretend-token")
            val reading = runBlocking { ask(connection) }
            worker.join(5_000)
            received to reading
        }

    @Test
    fun eachSourceReadsItsOwnSensor() {
        val (live, reading) = askPretendServer("200 OK", reply("28.6")) { fetchFuel(it, DataSource.LIVE) }
        assertTrue(live, live.startsWith("GET /api/states/sensor.passport_fuel HTTP"))
        assertTrue("Authorization: Bearer pretend-token" in live)
        assertEquals(FuelReading.Available(28.6), reading)

        val (simulated, _) = askPretendServer("200 OK", reply("62")) { fetchFuel(it, DataSource.SIMULATED) }
        assertTrue(simulated.startsWith("GET /api/states/sensor.passport_simulated_fuel HTTP"))

        val (liveEngine, engine) = askPretendServer("200 OK", reply("on")) { fetchEngine(it, DataSource.LIVE) }
        assertTrue(liveEngine.startsWith("GET /api/states/binary_sensor.passport_engine HTTP"))
        assertEquals(EngineReading.Running, engine)

        val (simEngine, _) = askPretendServer("200 OK", reply("on")) { fetchEngine(it, DataSource.SIMULATED) }
        assertTrue(simEngine.startsWith("GET /api/states/binary_sensor.passport_simulated_engine HTTP"))
    }

    @Test
    fun errorsAreExplainedInsteadOfShowingANumber() {
        for (status in listOf("401 Unauthorized", "403 Forbidden", "404 Not Found", "500 Error", "302 Found\r\nLocation: http://127.0.0.1:1/")) {
            val (_, fuel) = askPretendServer(status, reply("50")) { fetchFuel(it, DataSource.LIVE) }
            assertTrue(status, fuel is FuelReading.Problem)
            val (_, engine) = askPretendServer(status, reply("off")) { fetchEngine(it, DataSource.LIVE) }
            assertTrue(status, engine is EngineReading.Problem)
        }
        val (_, notHomeAssistant) = askPretendServer("200 OK", "<html>") { fetchFuel(it, DataSource.LIVE) }
        assertTrue(notHomeAssistant is FuelReading.Problem)
    }

    @Test
    fun theTokenIsHiddenWhenPrinted() {
        assertFalse("secret" in Connection("http://192.168.1.50", "secret").toString())
    }
}
