/*
 * Doors.kt: the doors, the tailgate and the lock.
 *
 * Each one is a separate sensor in Home Assistant. This file only READS them.
 *
 * THE MOST IMPORTANT RULE: null means "we don't know". It must never be shown as closed or locked,
 * because you might rely on that and walk away from an open car.
 */
package com.passportpilot.app.data

import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import org.json.JSONException
import org.json.JSONObject

/**
 * Every part that can open.
 *
 * SAFE TO CHANGE: the label (what you see on screen).
 * CHANGE WITH CARE: "id" is used in the Home Assistant sensor's name, and by the 3D car.
 */
enum class Door(val id: String, val label: String) {
    DRIVER("driver_door", "Driver door"),
    PASSENGER("passenger_door", "Passenger door"),
    REAR_LEFT("rear_left_door", "Rear left door"),
    REAR_RIGHT("rear_right_door", "Rear right door"),
    TAILGATE("tailgate", "Tailgate"),
}

/**
 * What we know about the doors and lock. A door missing from "open" is unknown.
 * "Boolean?" can be true, false or null (not known).
 */
data class BodyStatus(val open: Map<Door, Boolean> = emptyMap(), val locked: Boolean? = null) {
    /** The names of the parts that are definitely open. */
    val openNames get() = Door.entries.filter { open[it] == true }.map { it.label }

    /** True only when every part has reported in. */
    val allKnown get() = open.size == Door.entries.size

    /** The words on the screen. "All closed" needs a clear answer from every single part. */
    fun doorWord() = when {
        openNames.size == 1 -> "${openNames.single()} open"
        openNames.isNotEmpty() -> "${openNames.size} open"
        allKnown -> "All closed"
        else -> "Unavailable"
    }

    fun lockWord() = when (locked) {
        true -> "Locked"
        false -> "Unlocked"
        null -> "Unavailable"
    }
}

/** Asks for all five doors and the lock at once. A failed question simply stays unknown. */
suspend fun fetchBody(connection: Connection, source: DataSource): BodyStatus = coroutineScope {
    val doors = Door.entries.map { door ->
        async { door to fetchOnOff(connection, source.bodyEntityStart + door.id) }
    }
    val lock = async { fetchOnOff(connection, source.bodyEntityStart + "lock") }
    val open = buildMap {
        for ((door, isOpen) in doors.awaitAll()) if (isOpen != null) put(door, isOpen)
    }
    // Home Assistant's own rule for lock sensors: "on" means UNLOCKED. "?.not()" flips it over.
    BodyStatus(open, locked = lock.await()?.not())
}

private suspend fun fetchOnOff(connection: Connection, entityId: String): Boolean? =
    when (val reply = askHomeAssistant(connection, entityId)) {
        is Reply.Problem -> null
        is Reply.Answer -> parseOnOff(reply.json)
    }

/** "on" is true and "off" is false. Everything else, such as "unavailable", is null. */
fun parseOnOff(json: String): Boolean? = try {
    when (JSONObject(json).getString("state")) {
        "on" -> true
        "off" -> false
        else -> null
    }
} catch (_: JSONException) {
    null
}
