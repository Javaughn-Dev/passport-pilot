/*
 * CarView.kt: the 3D Passport you can spin with your finger. It also reacts to the engine and door readings.
 *
 * The car is drawn by a small web page stored inside the app (assets/car.html). A "WebView" is a
 * mini web browser that can sit inside an app's screen. Ours is locked down: it can only
 * open that one built-in page, and it can't use the network.
 *
 * To change the trembling or exhaust, edit assets/engine-effects.js.
 * To change the view or lighting, edit home-assistant/passport-card/passport-card.js. The car itself
 * is the 3D model beside it, passport.glb. Changing either one affects both
 * the app and your Home Assistant card (which needs the new file uploaded).
 */
package com.passportpilot.app.ui

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Color
import android.view.MotionEvent
import android.view.ViewConfiguration
import android.view.ViewGroup
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.foundation.layout.Box
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalInspectionMode
import androidx.compose.ui.viewinterop.AndroidView
import com.passportpilot.app.data.BodyStatus
import com.passportpilot.app.data.EngineReading
import kotlin.math.abs
import org.json.JSONObject

// This looks like a website, but nothing is downloaded. Android reserves this address for apps, and
// openBuiltInFile below answers every request with a file packed inside the app.
private const val BUILT_IN = "https://appassets.androidplatform.net/"

// The only files the page may open, and what kind of file each one is.
private val CAR_FILES = mapOf(
    "car.html" to "text/html",
    "engine-effects.js" to "text/javascript",
    "passport-card.js" to "text/javascript",
    "passport-three.js" to "text/javascript",
    "passport.glb" to "model/gltf-binary",
)

/**
 * The word sent to assets/engine-effects.js for each reading. Only a real "running" reading may
 * animate the car. No answer or a problem is "unknown", never "off".
 */
internal fun engineWord(engine: EngineReading?) = when (engine) {
    null -> "checking" // Still waiting for the first answer.
    EngineReading.Running -> "running"
    EngineReading.Off -> "off"
    EngineReading.NoCurrentReading, is EngineReading.Problem -> "unknown"
}

/**
 * The doors as text the page understands, such as {"driver_door":true,"tailgate":false}.
 * Unknown doors are left out, and the page draws those closed. The words under the car say so.
 */
internal fun doorText(body: BodyStatus?): String =
    JSONObject(body?.open.orEmpty().mapKeys { it.key.id }).toString()

@Composable
fun CarView(engine: EngineReading?, body: BodyStatus?, modifier: Modifier = Modifier) {
    // Becomes true if Android has to shut down the mini browser, for example when memory is low.
    var hasStopped by remember { mutableStateOf(false) }

    // Android Studio's preview can't run a WebView, so it shows these words instead.
    if (hasStopped || LocalInspectionMode.current) {
        Box(modifier, contentAlignment = Alignment.Center) {
            Text("3D view unavailable", color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        return
    }

    // AndroidView lets us place an older-style Android view, such as a WebView, on this screen.
    AndroidView(
        factory = { context -> createCarWebView(context, onStopped = { hasStopped = true }) },
        // Runs at the start, and again whenever a reading changes.
        update = { webView ->
            // A note kept on the view, for when the page loads. The page ignores anything unchanged.
            webView.tag = "window.showEngine?.('${engineWord(engine)}');window.showDoors?.(${doorText(body)})"
            webView.sendReadings()
        },
        onRelease = { it.destroy() }, // Frees its memory when you leave the page.
        modifier = modifier,
    )
}

/** Passes the latest readings to the page. The "?." skips this if the page isn't ready yet. */
private fun WebView.sendReadings() {
    (tag as? String)?.let { evaluateJavascript(it, null) }
}

// JavaScript is what draws the car. It's safe here because only our own built-in page can run.
@SuppressLint("SetJavaScriptEnabled")
private fun createCarWebView(context: Context, onStopped: () -> Unit) = WebView(context).apply {
    // Fill the whole area CarView is given. Without this, the page would have no height.
    layoutParams = ViewGroup.LayoutParams(MATCH_PARENT, MATCH_PARENT)

    settings.javaScriptEnabled = true
    settings.blockNetworkLoads = true // No internet and no home network.
    settings.allowFileAccess = false // No files from the phone.
    settings.allowContentAccess = false
    settings.textZoom = 100

    setBackgroundColor(Color.TRANSPARENT) // Lets the app's own background show behind the car.
    isVerticalScrollBarEnabled = false
    isHorizontalScrollBarEnabled = false

    webViewClient = object : WebViewClient() {
        // Returning true means "don't go there". The page can never lead anywhere else.
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = true

        // Runs for everything the page asks for. Nothing ever goes out to a network.
        override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest) =
            openBuiltInFile(view.context, request.url.toString())

        // The page is ready now, so give it the latest readings.
        override fun onPageFinished(view: WebView, url: String) = view.sendReadings()

        // Without this, the whole app would close if the mini browser stopped.
        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
            onStopped()
            return true
        }
    }
    keepSidewaysSwipes()
    loadUrl(BUILT_IN + "car.html")
}

/** Opens one of the CAR_FILES. Any other request gets "not found". */
private fun openBuiltInFile(context: Context, url: String): WebResourceResponse {
    val name = url.removePrefix(BUILT_IN)
    val type = CAR_FILES[name]
        ?: return WebResourceResponse("text/plain", "utf-8", 404, "Not found", null, null)
    return WebResourceResponse(type, "utf-8", context.assets.open(name))
}

/**
 * Decides who gets your finger movement. Sideways spins the car. Up and down scrolls the page
 * or refreshes. Once a sideways swipe has started, the page can't take it over.
 */
@SuppressLint("ClickableViewAccessibility")
private fun WebView.keepSidewaysSwipes() {
    // The distance a finger must move before Android counts it as a swipe rather than a tap.
    val swipeDistance = ViewConfiguration.get(context).scaledTouchSlop / 2f
    var startX = 0f
    var startY = 0f
    setOnTouchListener { view, event ->
        when (event.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                startX = event.x
                startY = event.y
            }
            MotionEvent.ACTION_MOVE -> {
                val sideways = abs(event.x - startX)
                if (sideways > swipeDistance && sideways > abs(event.y - startY)) {
                    view.parent?.requestDisallowInterceptTouchEvent(true)
                }
            }
        }
        false // "false" passes the touch on to the car as well.
    }
}
