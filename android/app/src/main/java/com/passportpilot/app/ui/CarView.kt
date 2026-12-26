/*
 * CarView.kt: the 3D Passport you can spin with your finger.
 *
 * The car is drawn by a small web page stored inside the app (assets/car.html). A "WebView" is a
 * mini web browser that can sit inside an app's screen. Ours is locked down: it can only
 * open that one built-in page, and it can't use the network.
 *
 * To change the car itself, edit home-assistant/passport-card/passport-card.js. That changes both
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
import kotlin.math.abs

// "android_asset" means the files packed inside the app, not a website.
private const val CAR_PAGE = "file:///android_asset/car.html"

@Composable
fun CarView(modifier: Modifier = Modifier) {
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
        onRelease = { it.destroy() }, // Frees its memory when you leave the page.
        modifier = modifier,
    )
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

        // Without this, the whole app would close if the mini browser stopped.
        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
            onStopped()
            return true
        }
    }
    keepSidewaysSwipes()
    loadUrl(CAR_PAGE)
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
