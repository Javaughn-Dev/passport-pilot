/*
 * DoorsTest.kt: checks that the app never claims a door is closed, or the car locked, without proof.
 */
package com.passportpilot.app

import com.passportpilot.app.data.BodyStatus
import com.passportpilot.app.data.Connection
import com.passportpilot.app.data.DataSource
import com.passportpilot.app.data.Door
import com.passportpilot.app.data.fetchBody
import com.passportpilot.app.data.parseOnOff
import com.passportpilot.app.ui.doorText
import java.net.InetAddress
import java.net.ServerSocket
import kotlin.concurrent.thread
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class DoorsTest {
    private val allClosed = Door.entries.associateWith { false }

    @Test
    fun onlyClearAnswersCount() {
        assertEquals(true, parseOnOff("""{"state":"on"}"""))
        assertEquals(false, parseOnOff("""{"state":"off"}"""))
        for (reply in listOf("""{"state":"unavailable"}""", """{"state":"unknown"}""", "{}", "<html>", "")) {
            assertNull(reply, parseOnOff(reply))
        }
    }

    @Test
    fun allClosedNeedsEveryDoor() {
        assertEquals("All closed", BodyStatus(allClosed).doorWord())
        assertEquals("Unavailable", BodyStatus(allClosed - Door.TAILGATE).doorWord())
        assertEquals("Unavailable", BodyStatus().doorWord())
        assertEquals("Unavailable", BodyStatus(allClosed).lockWord())
    }

    @Test
    fun openDoorsAreAlwaysMentioned() {
        assertEquals("Tailgate open", BodyStatus(mapOf(Door.TAILGATE to true)).doorWord())
        assertEquals("2 open", BodyStatus(allClosed + (Door.DRIVER to true) + (Door.REAR_LEFT to true)).doorWord())
    }

    @Test
    fun the3DCarGetsOnlyKnownDoors() {
        assertEquals("{}", doorText(null))
        val sent = JSONObject(doorText(BodyStatus(mapOf(Door.DRIVER to true, Door.TAILGATE to false))))
        assertEquals(2, sent.length())
        assertTrue(sent.getBoolean("driver_door"))
        assertFalse(sent.getBoolean("tailgate"))
    }

    /** Runs a pretend Home Assistant that knows only the sensors in "states". */
    private fun ask(source: DataSource, states: Map<String, String>): BodyStatus =
        ServerSocket(0, 20, InetAddress.getByName("127.0.0.1")).use { server ->
            thread(isDaemon = true) {
                repeat(6) {
                    server.accept().use { socket ->
                        val lines = socket.getInputStream().bufferedReader()
                        val request = generateSequence { lines.readLine() }.takeWhile { it.isNotEmpty() }.toList()
                        val entity = request.first().split(" ")[1].substringAfterLast("/")
                        val state = states[entity]
                        val body = """{"state":"$state"}"""
                        val status = if (state == null) "404 Not Found" else "200 OK"
                        socket.getOutputStream().write(
                            "HTTP/1.1 $status\r\nContent-Length: ${body.length}\r\nConnection: close\r\n\r\n$body".toByteArray(),
                        )
                    }
                }
            }
            runBlocking { fetchBody(Connection("http://127.0.0.1:${server.localPort}", "pretend-token"), source) }
        }

    @Test
    fun homeAssistantsLockSensorIsTheOtherWayRound() {
        // For a lock sensor, Home Assistant's "on" means unlocked.
        assertEquals(false, ask(DataSource.LIVE, mapOf("binary_sensor.passport_lock" to "on")).locked)
        assertEquals(true, ask(DataSource.LIVE, mapOf("binary_sensor.passport_lock" to "off")).locked)
    }

    @Test
    fun simulatedDoorsNeverShowAsLive() {
        val states = mapOf(
            "binary_sensor.passport_simulated_tailgate" to "on",
            "binary_sensor.passport_simulated_driver_door" to "unavailable",
        )
        assertEquals(BodyStatus(), ask(DataSource.LIVE, states))
        assertEquals(BodyStatus(mapOf(Door.TAILGATE to true)), ask(DataSource.SIMULATED, states))
    }
}
