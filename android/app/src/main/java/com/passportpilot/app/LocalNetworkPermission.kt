/*
 * LocalNetworkPermission.kt: handles Android's "local network" permission.
 *
 * From Android 17, an app must ask before it can talk to devices in your home. Without the
 * permission, requests to Home Assistant just time out with no explanation, so we check first.
 */
package com.passportpilot.app

import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import com.passportpilot.app.data.isHomeNetworkHost
import java.net.URI

/** Android's official name for this permission. AndroidManifest.xml must list the same name. */
const val LOCAL_NETWORK_PERMISSION = "android.permission.ACCESS_LOCAL_NETWORK"

/** SAFE TO CHANGE: the message shown when the permission is turned off. */
const val PERMISSION_HELP =
    "Passport Pilot needs permission to reach your home network. On your phone, open " +
        "Settings > Apps > Passport Pilot > Permissions > Nearby devices, and choose Allow."

/** True when we still need to ask before contacting this address. */
fun needsLocalNetworkPermission(context: Context, address: String): Boolean {
    // Phones older than Android 17 (which developers call "API 37") don't have this permission.
    if (Build.VERSION.SDK_INT < 37) return false

    // Addresses on the public internet don't need it.
    if (!isHomeNetworkHost(URI(address).host)) return false

    return context.checkSelfPermission(LOCAL_NETWORK_PERMISSION) != PackageManager.PERMISSION_GRANTED
}
