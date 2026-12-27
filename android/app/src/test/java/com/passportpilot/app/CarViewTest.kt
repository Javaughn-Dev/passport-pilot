/*
 * CarViewTest.kt: checks that the 3D car never claims to know something it doesn't.
 */
package com.passportpilot.app

import com.passportpilot.app.data.EngineReading
import com.passportpilot.app.ui.engineWord
import org.junit.Assert.assertEquals
import org.junit.Test

class CarViewTest {
    @Test
    fun onlyRealReadingsShowRunningOrOff() {
        assertEquals("running", engineWord(EngineReading.Running))
        assertEquals("off", engineWord(EngineReading.Off))
        assertEquals("checking", engineWord(null))
        assertEquals("unknown", engineWord(EngineReading.NoCurrentReading))
        assertEquals("unknown", engineWord(EngineReading.Problem("No connection")))
    }
}
